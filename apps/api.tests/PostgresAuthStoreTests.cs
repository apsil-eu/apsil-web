using System.Security.Cryptography;
using System.Text.Json;
using Apsil.Api;
using Xunit;

namespace Apsil.Api.Tests;

public sealed class PostgresAuthStoreTests
{
    private const string PgConnEnv = "APSIL_TEST_PG_CONN";
    private const string RequirePgEnv = "APSIL_REQUIRE_PG_TESTS";

    [Fact]
    public async Task InMemoryAuthStore_CoreFlowsAndParity()
    {
        InMemoryAuthStore store = new();
        await RunAuthStoreContractSuiteAsync(store);
    }

    [Fact]
    public void Es256JwtService_AdditionalPublicJwkAndFailFast()
    {
        Assert.Throws<InvalidOperationException>(() => new Es256JwtService(null, null, allowEphemeralKey: false));

        using Es256JwtService jwt = new(null, null, allowEphemeralKey: true);
        using ECDsa extraKey = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        ECParameters ep = extraKey.ExportParameters(false);
        string ex = Es256JwtService.Base64UrlEncode(ep.Q.X!);
        string ey = Es256JwtService.Base64UrlEncode(ep.Q.Y!);
        string extraKid = Es256JwtService.ComputeKeyId(ep.Q.X!, ep.Q.Y!);

        jwt.RegisterAdditionalPublicJwk(new
        {
            kty = "EC",
            crv = "P-256",
            alg = "ES256",
            use = "sig",
            kid = extraKid,
            x = ex,
            y = ey
        });

        using JsonDocument jwks = JsonDocument.Parse(jwt.GetJwksJson());
        JsonElement keys = jwks.RootElement.GetProperty("keys");
        Assert.Equal(2, keys.GetArrayLength());
        Assert.Contains(keys.EnumerateArray(), k => k.GetProperty("kid").GetString() == jwt.SigningKeyId);
        Assert.Contains(keys.EnumerateArray(), k => k.GetProperty("kid").GetString() == extraKid);
        Assert.DoesNotContain(keys.EnumerateArray(), k => k.TryGetProperty("d", out _));
    }

    [Fact]
    public async Task Es256JwtService_IssueAndVerifyToken()
    {
        using Es256JwtService jwt = new(null, null, allowEphemeralKey: true);
        Guid userId = Guid.NewGuid();
        Guid deviceId = Guid.NewGuid();

        string token = jwt.IssueAccessToken(userId, deviceId, "PilotX", "tester", "device:pair profile:read", TimeSpan.FromMinutes(15));
        VerifiedAccessToken? verified = await jwt.VerifyAccessTokenAsync(token);

        Assert.NotNull(verified);
        Assert.Equal(userId, verified.UserId);
        Assert.Equal(deviceId, verified.DeviceId);
        Assert.Equal("PilotX", verified.DisplayName);
        Assert.Equal("tester", verified.Role);
        Assert.Equal("device:pair profile:read", verified.Scope);
        Assert.Null(await jwt.VerifyAccessTokenAsync(token + "tamper"));
    }

    [Fact]
    public async Task PostgresAuthStore_FullIntegrationSuite()
    {
        string? conn = Environment.GetEnvironmentVariable(PgConnEnv);
        bool requirePg = string.Equals(Environment.GetEnvironmentVariable(RequirePgEnv), "1", StringComparison.Ordinal);

        if (string.IsNullOrWhiteSpace(conn))
        {
            if (requirePg)
            {
                Assert.Fail($"{RequirePgEnv}=1 but {PgConnEnv} is not set.");
            }
            return;
        }

        await using PostgresAuthStore store = new(conn);
        await RunAuthStoreContractSuiteAsync(store);
    }

    private static async Task RunAuthStoreContractSuiteAsync(IApsilAuthStore store)
    {
        // 1. Idempotent schema initialization
        await store.EnsureSchemaAsync();
        await store.EnsureSchemaAsync();
        Assert.True(store.IsReady);

        string suffix = Guid.NewGuid().ToString("N").Substring(0, 12);
        string adminDiscord = "pg-admin-" + suffix;
        string userDiscord = "pg-user-" + suffix;
        UserRecord? admin = null;
        UserRecord? user = null;

        try
        {
            // 2. Users, upsert, privacy, roles & admin count
            admin = await store.UpsertDiscordUserAsync(adminDiscord, "AdminInit", isBootstrapAdmin: true);
            Assert.Equal("admin", admin.Role);
            Assert.Equal("Approx", admin.PrivacyLevel);

            UserRecord adminUpdated = await store.UpsertDiscordUserAsync(adminDiscord, "AdminRenamed", isBootstrapAdmin: false);
            Assert.Equal(admin.Id, adminUpdated.Id);
            Assert.Equal("AdminRenamed", adminUpdated.DisplayName);
            Assert.Equal("admin", adminUpdated.Role);

            UserRecord? fetched = await store.GetUserByIdAsync(admin.Id);
            Assert.NotNull(fetched);
            Assert.Equal("AdminRenamed", fetched.DisplayName);

            user = await store.UpsertDiscordUserAsync(userDiscord, "PilotOne", isBootstrapAdmin: false);
            Assert.Equal("user", user.Role);

            UserRecord? privUpdated = await store.UpdatePrivacyLevelAsync(user.Id, "Zone");
            Assert.NotNull(privUpdated);
            Assert.Equal("Zone", privUpdated.PrivacyLevel);

            UserRecord? roleUpdated = await store.UpdateUserRoleAsync(admin.Id, user.Id, "tester");
            Assert.NotNull(roleUpdated);
            Assert.Equal("tester", roleUpdated.Role);

            Assert.True(await store.CountAdminsAsync() >= 1);

            // 3. Web sessions create / lookup / revoke
            (string rawSess, WebSessionRecord sess) = await store.CreateWebSessionAsync(user.Id, TimeSpan.FromMinutes(30));
            Assert.Equal(user.Id, sess.UserId);
            WebSessionRecord? activeSess = await store.GetActiveWebSessionAsync(rawSess);
            Assert.NotNull(activeSess);
            Assert.Equal(sess.CsrfToken, activeSess.CsrfToken);
            await store.RevokeWebSessionAsync(rawSess);
            Assert.Null(await store.GetActiveWebSessionAsync(rawSess));

            // 4. OAuth state single-use consumption
            string stateHash = Es256JwtService.Sha256Hex("state-" + suffix);
            await store.SaveOAuthStateAsync(stateHash, "verifier-" + suffix, TimeSpan.FromMinutes(10));
            OAuthStateRecord? consumedState = await store.ConsumeOAuthStateAsync(stateHash);
            Assert.NotNull(consumedState);
            Assert.Equal("verifier-" + suffix, consumedState.CodeVerifier);
            Assert.Null(await store.ConsumeOAuthStateAsync(stateHash));

            // 5. RFC 8628 device flow + slow_down + re-approve rejection
            string rawDeviceCode = Es256JwtService.GenerateRandomToken(32);
            string userCode = GenerateUniqueUserCode();
            await store.CreateDeviceCodeAsync(rawDeviceCode, userCode, "apsil-agent", "device:pair profile:read", TimeSpan.FromMinutes(5));

            DevicePollResult pending = await store.PollAndConsumeDeviceCodeAsync(rawDeviceCode);
            Assert.Equal("authorization_pending", pending.Status);

            DevicePollResult slow = await store.PollAndConsumeDeviceCodeAsync(rawDeviceCode);
            Assert.Equal("slow_down", slow.Status);

            DeviceApproveResult appr = await store.ApproveDeviceCodeAsync(userCode, user.Id, "TestRig");
            Assert.True(appr.Success);
            Assert.NotNull(appr.Device);
            Guid deviceId = appr.Device.Id;

            DeviceApproveResult reAppr = await store.ApproveDeviceCodeAsync(userCode, user.Id, "TestRigAgain");
            Assert.False(reAppr.Success);

            // Force past 5s interval or wait? Use fresh approved device code to test immediate consumption
            string rawDeviceCode2 = Es256JwtService.GenerateRandomToken(32);
            string userCode2 = GenerateUniqueUserCode();
            await store.CreateDeviceCodeAsync(rawDeviceCode2, userCode2, "apsil-agent", "device:pair profile:read", TimeSpan.FromMinutes(5));
            DeviceApproveResult appr2 = await store.ApproveDeviceCodeAsync(userCode2, user.Id, "TestRig2");
            Assert.True(appr2.Success);
            Assert.NotNull(appr2.Device);

            DevicePollResult approvedPoll = await store.PollAndConsumeDeviceCodeAsync(rawDeviceCode2);
            Assert.Equal("approved", approvedPoll.Status);
            Assert.Equal(user.Id, approvedPoll.UserId);
            Assert.Equal(appr2.Device.Id, approvedPoll.DeviceId);

            // 6. RFC 9700 refresh token rotation + reuse detection revoking family & device
            string rt1 = await store.IssueRefreshTokenAsync(user.Id, deviceId, "device:pair profile:read", TimeSpan.FromDays(30));
            RefreshRotationResult rot1 = await store.RotateRefreshTokenAsync(rt1, TimeSpan.FromDays(30));
            Assert.True(rot1.Success);
            Assert.False(rot1.ReuseDetected);
            Assert.NotNull(rot1.NewRefreshToken);

            RefreshRotationResult reuse = await store.RotateRefreshTokenAsync(rt1, TimeSpan.FromDays(30));
            Assert.False(reuse.Success);
            Assert.True(reuse.ReuseDetected);

            RefreshRotationResult afterReuse = await store.RotateRefreshTokenAsync(rot1.NewRefreshToken, TimeSpan.FromDays(30));
            Assert.False(afterReuse.Success);

            DeviceRecord? revokedDev = await store.GetDeviceByIdAsync(deviceId);
            Assert.NotNull(revokedDev);
            Assert.NotNull(revokedDev.RevokedAt);

            // 7. Device list & explicit revoke on second device
            List<DeviceRecord> devices = await store.ListDevicesAsync(user.Id);
            Assert.True(devices.Count >= 2);
            Assert.True(await store.RevokeDeviceAsync(user.Id, appr2.Device.Id));
            DeviceRecord? revokedDev2 = await store.GetDeviceByIdAsync(appr2.Device.Id);
            Assert.NotNull(revokedDev2);
            Assert.NotNull(revokedDev2.RevokedAt);

            // 8. WebAuthn challenge + passkey lifecycle & monotonic sign_count guard
            string chHash = Es256JwtService.Sha256Hex("ch-" + suffix);
            await store.SaveWebAuthnChallengeAsync(chHash, "register", user.Id, "{}", TimeSpan.FromMinutes(5));
            WebAuthnChallengeRecord? ch = await store.ConsumeWebAuthnChallengeAsync(chHash, "register", user.Id);
            Assert.NotNull(ch);
            Assert.Null(await store.ConsumeWebAuthnChallengeAsync(chHash, "register", user.Id));

            string credId = "cred-" + suffix;
            PasskeyRecord? pk = await store.CreatePasskeyAsync(user.Id, credId, "WinHello", "public-key", "cose-b64", 10, "internal");
            Assert.NotNull(pk);
            Assert.Null(await store.CreatePasskeyAsync(user.Id, credId, "Dup", "public-key", "cose-b64", 10, "internal"));

            PasskeyRecord? pkByCred = await store.GetPasskeyByCredentialIdAsync(credId);
            Assert.NotNull(pkByCred);
            Assert.Single(await store.ListPasskeysAsync(user.Id));

            Assert.True(await store.UpdatePasskeyUsageAsync(pk.Id, 11));
            Assert.False(await store.UpdatePasskeyUsageAsync(pk.Id, 9));
            Assert.True(await store.DeletePasskeyAsync(user.Id, pk.Id));
            Assert.Null(await store.GetPasskeyByCredentialIdAsync(credId));

            // 9. Admin overview pagination, audit log & purge expired
            AdminOverviewData ov = await store.GetAdminOverviewAsync(offset: 0, limit: 10);
            Assert.True(ov.TotalUsers >= 2);
            Assert.True(ov.RoleAdminCount >= 1);
            Assert.True(ov.Users.Count >= 1);

            await store.AppendAuditAsync(user.Id, "test.event", "Audit check " + suffix);
            List<AuditEventRecord> audits = await store.ListAuditAsync(user.Id, 16);
            Assert.Contains(audits, a => a.Action == "test.event");

            _ = await store.PurgeExpiredAsync();

            // 10. Cascade delete
            await store.DeleteUserCascadeAsync(user.Id);
            Guid deletedUserId = user.Id;
            user = null;
            Assert.Null(await store.GetUserByIdAsync(deletedUserId));
            Assert.Empty(await store.ListDevicesAsync(deletedUserId));
            Assert.Empty(await store.ListPasskeysAsync(deletedUserId));
            Assert.Empty(await store.ListAuditAsync(deletedUserId, 16));
        }
        finally
        {
            if (user is not null) await store.DeleteUserCascadeAsync(user.Id);
            if (admin is not null) await store.DeleteUserCascadeAsync(admin.Id);
        }
    }

    private static string GenerateUniqueUserCode()
    {
        string raw = Es256JwtService.GenerateUserCode();
        return raw;
    }
}
