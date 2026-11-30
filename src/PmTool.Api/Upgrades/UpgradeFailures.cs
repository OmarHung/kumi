using PmTool.Api.Responses;

namespace PmTool.Api.Upgrades;

/// <summary>版本與升級端點回的錯誤。代碼、狀態碼是對外合約（第 5.1 節的表）。</summary>
internal static class UpgradeFailures
{
    public static readonly ApiFailure OwnerOnly = new(
        StatusCodes.Status403Forbidden, ApiErrorCodes.SystemOwnerOnly, "只有組織擁有者能查看版本與升級。");

    public static readonly ApiFailure VersionInvalid = new(
        StatusCodes.Status422UnprocessableEntity, ApiErrorCodes.SystemVersionInvalid, "版本號要寫成「主.次.修」，例如 0.2.0。");

    public static readonly ApiFailure UpdaterNotConfigured = new(
        StatusCodes.Status409Conflict, ApiErrorCodes.SystemUpdaterNotConfigured, "這台伺服器沒有設定主機更新程式（Updates:UpdaterToken）。");

    public static readonly ApiFailure UpdaterOffline = new(
        StatusCodes.Status409Conflict, ApiErrorCodes.SystemUpdaterOffline, "主機上的更新程式沒有回應，請確認它有在執行。");

    public static readonly ApiFailure InstallNotReady = new(
        StatusCodes.Status409Conflict, ApiErrorCodes.SystemInstallNotReady, "這台主機的安裝目錄不能自動升級，請看更新程式回報的原因。");

    public static readonly ApiFailure UpgradeInProgress = new(
        StatusCodes.Status409Conflict, ApiErrorCodes.SystemUpgradeInProgress, "已經有一個升級在等待或進行中。");

    public static readonly ApiFailure ReleaseUnknown = new(
        StatusCodes.Status409Conflict, ApiErrorCodes.SystemReleaseUnknown, "這個版本不在最近一次檢查到的新版本裡，請先重新檢查。");

    public static readonly ApiFailure UpgradeAlreadyStarted = new(
        StatusCodes.Status409Conflict, ApiErrorCodes.SystemUpgradeAlreadyStarted, "升級已經開始，不能取消。");

    public static ApiFailure Of(UpgradeRequestOutcome outcome) => outcome switch
    {
        UpgradeRequestOutcome.UpdaterOffline => UpdaterOffline,
        UpgradeRequestOutcome.InstallNotReady => InstallNotReady,
        UpgradeRequestOutcome.InProgress => UpgradeInProgress,
        UpgradeRequestOutcome.ReleaseUnknown => ReleaseUnknown,
        _ => throw new ArgumentOutOfRangeException(nameof(outcome), outcome, "成功的結果沒有對應的錯誤。"),
    };
}
