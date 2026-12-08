using Microsoft.Extensions.Logging;
using Kumi.Abstractions;
using Kumi.Ai.Attachments;
using Kumi.Work;

namespace Kumi.Ai.NewItems;

/// <summary>沒附上的一個檔案與原因（給人看，繁體中文）。</summary>
internal sealed record NewItemAttachFailure(string FileName, string Reason);

/// <summary>
/// 套用新增項目的建議時，把剛建立好的一個項目的檔案（<see cref="NewItemDraft.Attachments"/>）以套用的人的身分附上去。
/// 項目已經建立了，所以附不上（檔案不見了、附件太多、工作引擎拒絕、丟例外）都不能讓整份建議退回待決定：回傳沒附上的檔案與原因，
/// 由呼叫的人寫進說明。檔案每次都重新從這則對話讀（和附件建議同一份規則），建議之後被清掉的就是找不到。
/// </summary>
internal sealed class NewItemAttacher(
    ConversationAttachmentReader conversationFiles, IAttachmentService itemAttachments, ILogger<NewItemAttacher> logger)
{
    private const string NotFound = "找不到這個檔案，可能已經刪掉了";

    private const string Unexpected = "發生未預期的錯誤";

    /// <param name="heartbeat">每處理完一個檔案呼叫一次：複製檔案可能比建立項目久，「建立中」的過期要看最後一次有動靜的時間。</param>
    public async Task<IReadOnlyList<NewItemAttachFailure>> AttachAsync(
        Actor actor, Guid? conversationId, string itemKey, IReadOnlyList<NewItemAttachment> attachments, Func<Task> heartbeat)
    {
        var failures = new List<NewItemAttachFailure>();
        foreach (var attachment in attachments)
        {
            if (await AttachOneAsync(actor, conversationId, itemKey, attachment) is { } reason)
            {
                failures.Add(new NewItemAttachFailure(attachment.FileName ?? attachment.Reference, reason));
            }

            await heartbeat();
        }

        return failures;
    }

    // 不跟著請求取消（和建立項目一樣）：使用者關掉頁面不能讓附檔停在一半。
    private async Task<string?> AttachOneAsync(Actor actor, Guid? conversationId, string itemKey, NewItemAttachment attachment)
    {
        if (attachment.AttachmentId is not { } id)
        {
            return NotFound;
        }

        using var timeout = new CancellationTokenSource(NewItemApplier.CreateTimeout);
        try
        {
            var opened = await conversationFiles.OpenAsync(actor, conversationId, id, timeout.Token);
            if (opened.Failure is not null)
            {
                return NotFound;
            }

            await using var content = opened.Value;
            var file = content.Attachment;
            var added = await itemAttachments.AddAsync(
                actor,
                itemKey,
                new NewAttachment { FileName = file.FileName, ContentType = file.ContentType, Content = content.Content },
                timeout.Token);
            return added.Failure?.Message;
        }
        catch (Exception exception) when (exception is not OutOfMemoryException)
        {
            // 只記例外的種類：訊息可能帶內部資訊。
            logger.LogError("套用新增項目的建議時附檔丟了例外：{ExceptionType}", exception.GetType().Name);
            return Unexpected;
        }
    }
}
