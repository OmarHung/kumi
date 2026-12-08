namespace Kumi.Ai.NewItems;

/// <summary>套用之後「哪些沒建立」的說明文字（給人看，繁體中文）。</summary>
internal static class NewItemApplyReport
{
    /// <summary>沒建立的項目與沒附上的檔案的說明；都沒有是 null。</summary>
    public static string? Of(
        IReadOnlyList<NewItemDraft> items,
        IReadOnlyList<(int Index, string Reason)> reasons,
        IReadOnlyList<(string ItemKey, NewItemAttachFailure Failure)> unattached)
    {
        var parts = new List<string>();
        if (reasons.Count > 0)
        {
            parts.Add(PartlyFailed(items, reasons));
        }

        if (unattached.Count > 0)
        {
            parts.Add(NotAttached(unattached));
        }

        return parts.Count == 0 ? null : string.Concat(parts);
    }

    /// <summary>項目建好了、檔案沒附上：哪個項目的哪個檔案與原因。</summary>
    public static string NotAttached(IReadOnlyList<(string ItemKey, NewItemAttachFailure Failure)> unattached) =>
        "有幾個檔案沒有附上：" + string.Join("；", unattached.Select(u => $"{u.ItemKey} 的「{u.Failure.FileName}」（{u.Failure.Reason.TrimEnd('。')}）")) + "。";

    /// <summary>有項目沒建立成功：<paramref name="reasons"/> 是依項目順序的「第 N 個」與原因。</summary>
    public static string PartlyFailed(IReadOnlyList<NewItemDraft> items, IReadOnlyList<(int Index, string Reason)> reasons) =>
        "有幾個沒有建立：" + string.Join("；", reasons.Select(r => $"第 {r.Index + 1} 個「{items[r.Index].Title}」（{r.Reason}）")) + "。其餘已經建立。";

    public static string Interrupted(IReadOnlyList<NewItemDraft> items, IReadOnlyList<string?> keys)
    {
        var missing = Enumerable.Range(0, items.Count).Where(i => i >= keys.Count || keys[i] is null).ToList();
        var text = missing.Count == 0
            ? "建立的過程中斷了。"
            : "建立的過程中斷了。這幾個沒有建立：" + string.Join("、", missing.Select(i => $"第 {i + 1} 個「{items[i].Title}」")) + "。其餘已經建立。";
        // 編號是建好就記下的、附檔在那之後：中斷時已經建立的項目不一定附上了檔案。
        var createdWithFiles = Enumerable.Range(0, items.Count).Any(i => i < keys.Count && keys[i] is not null && items[i].Attachments.Count > 0);
        return createdWithFiles ? text + "檔案可能沒有附上，請到項目確認。" : text;
    }
}
