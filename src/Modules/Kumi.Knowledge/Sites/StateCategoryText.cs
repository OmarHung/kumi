using Kumi.Blueprint.Model;

namespace Kumi.Knowledge.Sites;

/// <summary>狀態類別對外一律是 snake_case 文字，和藍圖文件與工作引擎的 API 一樣。</summary>
internal static class StateCategoryText
{
    public static string Of(StateCategory category) => category switch
    {
        StateCategory.Backlog => "backlog",
        StateCategory.NotStarted => "not_started",
        StateCategory.InProgress => "in_progress",
        StateCategory.Done => "done",
        StateCategory.Canceled => "canceled",
        _ => throw new ArgumentOutOfRangeException(nameof(category), category, "不認得的狀態類別。"),
    };
}
