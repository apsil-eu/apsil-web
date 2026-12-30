using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace Apsil.Api;

public sealed record VerifiedAccessToken(
    Guid UserId,
    Guid DeviceId,
    string DisplayName,
    string Role,
    string Scope);

/// <summary>
/// Industry-standard ES256 JWT issuer, validator and JWKS exporter backed by
/// Microsoft.IdentityModel.JsonWebTokens and System.Security.Cryptography.
/// </summary>
public sealed class Es256JwtService : IDisposable
{
    public const string Issuer = "https://api.apsil.eu";
    public const string Audience = "apsil-agent";

    private const string UserCodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private readonly ECDsa _ecdsa;
    private readonly ECDsaSecurityKey _signingKey;
    private readonly SigningCredentials _signingCredentials;
    private readonly JsonWebTokenHandler _tokenHandler = new();
    private readonly TokenValidationParameters _validationParameters;
    private readonly List<object> _jwkKeys;
    private string _jwksJson;

    public bool IsEphemeral { get; }
    public string SigningKeyId { get; }

    public Es256JwtService(
        string? pemBase64,
        string? rawPem,
        bool allowEphemeralKey = false)
    {
        _ecdsa = ECDsa.Create();
        if (!string.IsNullOrWhiteSpace(pemBase64))
        {
            string decodedPem = Encoding.UTF8.GetString(Convert.FromBase64String(pemBase64.Trim()));
            _ecdsa.ImportFromPem(decodedPem);
            IsEphemeral = false;
        }
        else if (!string.IsNullOrWhiteSpace(rawPem))
        {
            _ecdsa.ImportFromPem(rawPem.Trim());
            IsEphemeral = false;
        }
        else if (allowEphemeralKey)
        {
            _ecdsa.GenerateKey(ECCurve.NamedCurves.nistP256);
            IsEphemeral = true;
        }
        else
        {
            _ecdsa.Dispose();
            throw new InvalidOperationException(
                "APSIL_JWT_ES256_PEM_B64 (or APSIL_JWT_ES256_PEM) is required outside Development environment.");
        }

        ECParameters pub = _ecdsa.ExportParameters(false);
        if (pub.Q.X is null || pub.Q.Y is null)
        {
            throw new InvalidOperationException("Invalid EC P-256 key parameters.");
        }

        string kid = ComputeKeyId(pub.Q.X, pub.Q.Y);
        SigningKeyId = kid;

        _signingKey = new ECDsaSecurityKey(_ecdsa) { KeyId = kid };
        _signingCredentials = new SigningCredentials(_signingKey, SecurityAlgorithms.EcdsaSha256);

        // Export public JWK only (no private scalar 'd') via Microsoft.IdentityModel.
        using ECDsa publicOnlyEcdsa = ECDsa.Create(pub);
        ECDsaSecurityKey publicKey = new(publicOnlyEcdsa) { KeyId = kid };
        JsonWebKey jwk = JsonWebKeyConverter.ConvertFromECDsaSecurityKey(publicKey);
        jwk.Use = "sig";
        jwk.Alg = SecurityAlgorithms.EcdsaSha256;

        _jwkKeys = new List<object>
        {
            new
            {
                kty = jwk.Kty,
                crv = jwk.Crv,
                alg = jwk.Alg,
                use = jwk.Use,
                kid = jwk.Kid,
                x = jwk.X,
                y = jwk.Y
            }
        };
        _jwksJson = JsonSerializer.Serialize(new { keys = _jwkKeys });

        _validationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = Issuer,
            ValidateAudience = true,
            ValidAudience = Audience,
            ValidateLifetime = true,
            RequireExpirationTime = true,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = _signingKey,
            ValidAlgorithms = new[] { SecurityAlgorithms.EcdsaSha256 },
            ClockSkew = TimeSpan.FromSeconds(30)
        };
    }

    public string GetJwksJson() => _jwksJson;

    public void RegisterAdditionalPublicJwk(object publicJwkEntry)
    {
        ArgumentNullException.ThrowIfNull(publicJwkEntry);
        _jwkKeys.Add(publicJwkEntry);
        _jwksJson = JsonSerializer.Serialize(new { keys = _jwkKeys });
    }

    public string IssueAccessToken(Guid userId, Guid deviceId, string displayName, string role, string scope, TimeSpan ttl)
    {
        DateTime nowUtc = DateTime.UtcNow;
        SecurityTokenDescriptor descriptor = new()
        {
            Issuer = Issuer,
            Audience = Audience,
            IssuedAt = nowUtc,
            NotBefore = nowUtc,
            Expires = nowUtc.Add(ttl),
            SigningCredentials = _signingCredentials,
            Claims = new Dictionary<string, object>
            {
                ["sub"] = userId.ToString("D"),
                ["did"] = deviceId.ToString("D"),
                ["name"] = displayName,
                ["role"] = string.IsNullOrWhiteSpace(role) ? "user" : role,
                ["scope"] = scope,
                ["jti"] = Guid.NewGuid().ToString("N")
            }
        };

        return _tokenHandler.CreateToken(descriptor);
    }

    public async Task<VerifiedAccessToken?> VerifyAccessTokenAsync(string? jwt)
    {
        if (string.IsNullOrWhiteSpace(jwt) || jwt.Length > 4096)
        {
            return null;
        }

        TokenValidationResult result = await _tokenHandler.ValidateTokenAsync(jwt, _validationParameters)
            .ConfigureAwait(false);
        if (!result.IsValid || result.ClaimsIdentity is null)
        {
            return null;
        }

        string? sub = result.Claims.TryGetValue("sub", out object? subObj) ? subObj?.ToString() : null;
        string? did = result.Claims.TryGetValue("did", out object? didObj) ? didObj?.ToString() : null;
        if (!Guid.TryParse(sub, out Guid userId) || !Guid.TryParse(did, out Guid deviceId))
        {
            return null;
        }

        string displayName = result.Claims.TryGetValue("name", out object? nameObj) ? (nameObj?.ToString() ?? string.Empty) : string.Empty;
        string role = result.Claims.TryGetValue("role", out object? roleObj) && !string.IsNullOrWhiteSpace(roleObj?.ToString())
            ? roleObj!.ToString()!
            : "user";
        string scope = result.Claims.TryGetValue("scope", out object? scopeObj) ? (scopeObj?.ToString() ?? string.Empty) : string.Empty;
        return new VerifiedAccessToken(userId, deviceId, displayName, role, scope);
    }

    public static string Sha256Hex(string input)
    {
        byte[] hash = SHA256.HashData(Encoding.UTF8.GetBytes(input));
        return Convert.ToHexStringLower(hash);
    }

    public static string ComputePkceChallengeS256(string verifier)
    {
        byte[] hash = SHA256.HashData(Encoding.ASCII.GetBytes(verifier));
        return Base64UrlEncode(hash);
    }

    public static string GenerateRandomToken(int numBytes = 32)
    {
        byte[] buf = RandomNumberGenerator.GetBytes(numBytes);
        return Base64UrlEncode(buf);
    }

    public static string GenerateUserCode()
    {
        Span<byte> buf = stackalloc byte[8];
        RandomNumberGenerator.Fill(buf);
        char[] chars = new char[9];
        for (int i = 0; i < 4; i++)
        {
            chars[i] = UserCodeAlphabet[buf[i] % UserCodeAlphabet.Length];
        }
        chars[4] = '-';
        for (int i = 0; i < 4; i++)
        {
            chars[5 + i] = UserCodeAlphabet[buf[4 + i] % UserCodeAlphabet.Length];
        }
        return new string(chars);
    }

    public static string Base64UrlEncode(byte[] bytes) => Base64UrlEncoder.Encode(bytes);

    public static byte[] Base64UrlDecode(string value) => Base64UrlEncoder.DecodeBytes(value);

    public static string ComputeKeyId(byte[] xBytes, byte[] yBytes) =>
        Sha256Hex(Base64UrlEncode(xBytes) + "." + Base64UrlEncode(yBytes)).Substring(0, 16);

    public void Dispose()
    {
        _ecdsa.Dispose();
    }
}
