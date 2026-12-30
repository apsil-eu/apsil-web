namespace Apsil.Api;

public interface IApiExtensionModule : IAsyncDisposable
{
    void ConfigureServices(WebApplicationBuilder builder);
    void ConfigureJwt(Es256JwtService jwtService, bool allowEphemeralKey);
    void ConfigureMiddleware(WebApplication app);
    Task InitializeAndMapAsync(
        WebApplication app,
        IApsilAuthStore? authStore,
        Es256JwtService jwtService,
        AuthOptions authOptions,
        string dbConnectionString,
        bool enableMemoryStore);
}

public static class ApiExtensionRegistry
{
    private static readonly List<Func<IApiExtensionModule>> Factories = new();

    public static void Register(Func<IApiExtensionModule> factory)
    {
        ArgumentNullException.ThrowIfNull(factory);
        Factories.Add(factory);
    }

    public static List<IApiExtensionModule> CreateAll() =>
        Factories.Select(f => f()).ToList();
}
