using System.Reflection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace PmTool.Api.Upgrades;

internal static class UpgradeRegistration
{
    /// <summary>設定在這裡讀：設錯就讓啟動失敗，不等到第一次檢查。</summary>
    public static IServiceCollection AddUpgrades(this IServiceCollection services, IConfiguration configuration)
    {
        var options = UpdatesOptions.Read(configuration);
        services.AddSingleton(options);
        services.AddSingleton(ServerBuildInfo.FromAssembly(Assembly.GetExecutingAssembly()));
        services.AddHttpClient(ReleaseFeed.ClientName);
        services.AddSingleton<ReleaseFeed>();
        services.AddSingleton<ReleaseChecker>();
        services.AddSingleton<UpgradeCoordinator>();
        services.TryAddSingleton(ReleaseCheckSchedule.Default);

        // 檢查關掉時整個背景服務都不註冊（測試主機預設關著，不去連 GitHub）。
        if (options.CheckEnabled)
        {
            services.AddHostedService<ReleaseCheckWorker>();
        }

        return services;
    }
}
