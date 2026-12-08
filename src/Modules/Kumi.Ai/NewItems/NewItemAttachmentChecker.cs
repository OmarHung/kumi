using System.Globalization;
using Kumi.Abstractions;
using Kumi.Ai.Attachments;

namespace Kumi.Ai.NewItems;

/// <summary>
/// 新增項目建議的 <see cref="NewItemDraft.Attachments"/>：把模型給的檔名或編號換成這則對話裡使用者上傳的檔案（編號、檔名、大小）。
/// 檔案的範圍只有 <see cref="ConversationAttachmentReader"/> 一份規則（這個人、這則對話、已經送出的），和附件建議相同。
/// </summary>
internal static class NewItemAttachmentChecker
{
    private const string NoConversation = "只有在 Kumi 網頁的 AI 助理對話裡，使用者上傳的檔案才能附上去；這裡沒有對話，請拿掉 attachments。";

    /// <summary>
    /// 和 <paramref name="drafts"/> 一一對應的解析結果（空的項目是空清單）；問題記進 <paramref name="issues"/>。
    /// <paramref name="uploaded"/> 是這則對話裡上傳的檔案，沒有對話時是 null。
    /// </summary>
    public static IReadOnlyList<IReadOnlyList<NewItemAttachment>> Resolve(
        IReadOnlyList<NewItemDraft?> drafts, IReadOnlyList<AssistantAttachment>? uploaded, List<FailureDetail> issues)
    {
        var total = drafts.Sum(d => d?.Attachments?.Count ?? 0);
        if (total > AiRules.MaxAttachmentsPerNewItemProposal)
        {
            var limit = AiRules.MaxAttachmentsPerNewItemProposal.ToString(CultureInfo.InvariantCulture);
            issues.Add(NewItemChecker.Issue("items", $"一份建議合計最多附 {limit} 個檔案，現在有 {total} 個；請分成幾份建議。"));
            return [.. drafts.Select(_ => (IReadOnlyList<NewItemAttachment>)[])];
        }

        return [.. drafts.Select((draft, i) => ResolveItem(draft?.Attachments ?? [], uploaded, $"items[{i}].attachments", issues))];
    }

    private static IReadOnlyList<NewItemAttachment> ResolveItem(
        IReadOnlyList<NewItemAttachment?> attachments, IReadOnlyList<AssistantAttachment>? uploaded, string path, List<FailureDetail> issues)
    {
        var resolved = new List<NewItemAttachment>();
        for (var j = 0; j < attachments.Count; j++)
        {
            var reference = attachments[j]?.Reference?.Trim();
            var at = $"{path}[{j}]";
            if (string.IsNullOrEmpty(reference))
            {
                issues.Add(NewItemChecker.Issue(at, "要給檔名或附件編號。"));
                continue;
            }

            if (uploaded is null)
            {
                issues.Add(NewItemChecker.Issue(at, NoConversation));
                continue;
            }

            var file = ConversationAttachmentReader.Resolve(uploaded, reference);
            if (file.Failure is { } missing)
            {
                issues.Add(NewItemChecker.Issue(at, missing.Message));
                continue;
            }

            if (resolved.Any(r => r.AttachmentId == file.Value.Id))
            {
                issues.Add(NewItemChecker.Issue(at, $"「{file.Value.FileName}」在這個項目裡出現了不只一次。"));
                continue;
            }

            resolved.Add(new NewItemAttachment(reference)
            {
                AttachmentId = file.Value.Id,
                FileName = file.Value.FileName,
                SizeBytes = file.Value.SizeBytes,
            });
        }

        return resolved;
    }
}
