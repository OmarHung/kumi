using Testcontainers.PostgreSql;

namespace PmTool.Testing;

/// <summary>
/// 測試用的 PostgreSQL 容器，各測試專案以連結的方式共用這一份（csproj 的 Compile Include），設定只改一處。
/// </summary>
internal static class TestPostgres
{
    /// <summary>
    /// 容器的 /dev/shm。Docker 預設 64 MB（GitHub 的執行器就是），PostgreSQL 把統計資料放在動態共享記憶體，
    /// 一個測試開一個資料庫時物件越多用得越多：Ai 的測試在本機量到大約一千個資料庫時超過 64 MB、跑完約 95 MB，
    /// 超過之後每個查詢都是 53100「could not resize shared memory segment」（2026-11-27 起 CI 一次失敗四百多個；
    /// 本機的 Docker 給的上限大得多，所以只在 CI 失敗）。這裡只是上限，用多少佔多少。
    /// </summary>
    private const long SharedMemoryBytes = 1L << 30;

    /// <summary>
    /// 每個測試各開一個資料庫，閒置的連線池會累積；預設的 100 條在角色與遷移的測試裡碰過上限（too many clients）。
    /// </summary>
    private const int MaxConnections = 300;

    public static PostgreSqlContainer CreateContainer() =>
        new PostgreSqlBuilder("postgres:18")
            .WithCommand("-c", $"max_connections={MaxConnections}")
            // Testcontainers 呼叫這裡時 HostConfig 已經建好（連接埠對應在裡面）；萬一沒有就停下來，不要默默用回 64 MB。
            .WithCreateParameterModifier(parameters =>
                (parameters.HostConfig ?? throw new InvalidOperationException("Testcontainers 沒有建好 HostConfig，設不了 /dev/shm。")).ShmSize = SharedMemoryBytes)
            .Build();
}
