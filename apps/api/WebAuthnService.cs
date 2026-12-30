using System.Text;
using Fido2NetLib;
using Fido2NetLib.Objects;

namespace Apsil.Api;

/// <summary>
/// Thin wrapper around the industry-standard audited Fido2NetLib library (v4.3.3)
/// for W3C WebAuthn / FIDO2 Passkey registration and authentication ceremonies.
/// Zero custom CBOR, COSE, or signature-verification code.
/// </summary>
public sealed class WebAuthnService
{
    private readonly Fido2 _fido2;

    public string RpId { get; }
    public string ExpectedOrigin { get; }

    public WebAuthnService(string portalUrl, string? configuredRpId)
    {
        RpId = ResolveRpId(portalUrl, configuredRpId);
        ExpectedOrigin = ResolveExpectedOrigin(portalUrl);

        Fido2Configuration config = new()
        {
            RPID = RpId,
            RPName = "Apsil",
            Origins = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ExpectedOrigin },
            TimestampDriftTolerance = 300000
        };
        _fido2 = new Fido2(config);
    }

    public static string ResolveRpId(string portalUrl, string? configuredRpId)
    {
        if (!string.IsNullOrWhiteSpace(configuredRpId))
        {
            return configuredRpId.Trim().ToLowerInvariant();
        }

        if (Uri.TryCreate(portalUrl, UriKind.Absolute, out Uri? uri))
        {
            string host = uri.Host.ToLowerInvariant();
            if (string.Equals(host, "apsil.eu", StringComparison.Ordinal) || host.EndsWith(".apsil.eu", StringComparison.Ordinal))
            {
                return "apsil.eu";
            }
            return host;
        }

        return "apsil.eu";
    }

    public static string ResolveExpectedOrigin(string portalUrl)
    {
        if (Uri.TryCreate(portalUrl, UriKind.Absolute, out Uri? uri))
        {
            return uri.GetLeftPart(UriPartial.Authority);
        }
        return "https://portal.apsil.eu";
    }

    public CredentialCreateOptions CreateRegistrationOptions(UserRecord user, List<PasskeyRecord> existing)
    {
        Fido2User fidoUser = new()
        {
            Id = user.Id.ToByteArray(),
            Name = user.DisplayName,
            DisplayName = user.DisplayName
        };

        List<PublicKeyCredentialDescriptor> exclude = existing
            .Select(p => new PublicKeyCredentialDescriptor(Es256JwtService.Base64UrlDecode(p.CredentialId)))
            .ToList();

        AuthenticatorSelection selection = new()
        {
            ResidentKey = ResidentKeyRequirement.Required,
            UserVerification = UserVerificationRequirement.Preferred
        };

        return _fido2.RequestNewCredential(new RequestNewCredentialParams
        {
            User = fidoUser,
            ExcludeCredentials = exclude,
            AuthenticatorSelection = selection,
            AttestationPreference = AttestationConveyancePreference.None
        });
    }

    public async Task<RegisteredPublicKeyCredential> VerifyRegistrationAsync(
        AuthenticatorAttestationRawResponse attestation,
        string originalOptionsJson,
        Func<byte[], CancellationToken, Task<bool>> isCredentialUniqueAsync,
        CancellationToken ct)
    {
        CredentialCreateOptions originalOptions = CredentialCreateOptions.FromJson(originalOptionsJson);
        return await _fido2.MakeNewCredentialAsync(new MakeNewCredentialParams
        {
            AttestationResponse = attestation,
            OriginalOptions = originalOptions,
            IsCredentialIdUniqueToUserCallback = async (args, token) =>
                await isCredentialUniqueAsync(args.CredentialId, token)
        }, ct);
    }

    public AssertionOptions CreateLoginOptions()
    {
        return _fido2.GetAssertionOptions(new GetAssertionOptionsParams
        {
            AllowedCredentials = new List<PublicKeyCredentialDescriptor>(),
            UserVerification = UserVerificationRequirement.Preferred
        });
    }

    public async Task<VerifyAssertionResult> VerifyAssertionAsync(
        AuthenticatorAssertionRawResponse assertion,
        string originalOptionsJson,
        PasskeyRecord stored,
        CancellationToken ct)
    {
        AssertionOptions originalOptions = AssertionOptions.FromJson(originalOptionsJson);
        byte[] storedUserHandle = stored.UserId.ToByteArray();
        byte[] storedPublicKey = Convert.FromBase64String(stored.PublicKeyCose);
        uint storedCounter = stored.SignCount < 0 ? 0u : (uint)Math.Min(stored.SignCount, uint.MaxValue);

        return await _fido2.MakeAssertionAsync(new MakeAssertionParams
        {
            AssertionResponse = assertion,
            OriginalOptions = originalOptions,
            StoredPublicKey = storedPublicKey,
            StoredSignatureCounter = storedCounter,
            IsUserHandleOwnerOfCredentialIdCallback = (args, _) =>
            {
                if (args.UserHandle is null || args.UserHandle.Length == 0)
                {
                    return Task.FromResult(true);
                }
                return Task.FromResult(args.UserHandle.AsSpan().SequenceEqual(storedUserHandle));
            }
        }, ct);
    }

    public static string ExtractChallengeFromClientData(byte[] clientDataJsonBytes)
    {
        if (clientDataJsonBytes is null || clientDataJsonBytes.Length == 0)
        {
            return string.Empty;
        }
        using System.Text.Json.JsonDocument doc = System.Text.Json.JsonDocument.Parse(clientDataJsonBytes);
        if (doc.RootElement.TryGetProperty("challenge", out System.Text.Json.JsonElement ch) &&
            ch.ValueKind == System.Text.Json.JsonValueKind.String)
        {
            return ch.GetString() ?? string.Empty;
        }
        return string.Empty;
    }

    public static string NormalizeTransports(AuthenticatorTransport[]? transports)
    {
        if (transports is null || transports.Length == 0)
        {
            return string.Empty;
        }
        return string.Join(",", transports.Select(t => t.ToString().ToLowerInvariant()).Distinct(StringComparer.Ordinal));
    }

    public static string FormatUserDisplay(string raw) =>
        AuthEndpoints.SanitizeLabel(raw, "Passkey", 48);

    public static string ToSafeUtf8(byte[] bytes) => Encoding.UTF8.GetString(bytes);
}
