using Microsoft.Extensions.DependencyInjection;
using Kumi.Abstractions;
using Kumi.Ai.Tests.Actions.Attachments;
using Kumi.Ai.Tests.Assistant.Fakes;
using Kumi.Ai.Tests.Attachments;
using Kumi.Work;
using static Kumi.Ai.Tests.Attachments.AttachmentKit;

namespace Kumi.Ai.Tests.NewItems;

/// <summary>
/// 新增項目建議附上對話裡的檔案：建立建議時把檔名換成這則對話裡使用者上傳的檔案，套用時建好項目才附上去，
/// 附不上的不影響已經建立的項目。對話裡已經送出「規格.pdf」與「截圖.png」。
/// </summary>
[TestFixture]
public sealed class NewItemAttachmentTests : NewItemProposalTestBase
{
    private static readonly byte[] PdfBytes = Pdf(128);
    private static readonly byte[] PngBytes = Image(96);

    private RecordingItemAttachments _files = null!;
    private Guid _conversationId;
    private AssistantAttachment _spec = null!;
    private AssistantAttachment _screenshot = null!;

    protected override void ConfigureServices(IServiceCollection services)
    {
        _files = new RecordingItemAttachments();
        services.AddSingleton<IAttachmentService>(_files);
    }

    [SetUp]
    public async Task UploadAsync()
    {
        var conversation = await H.NewConversationAsync();
        _conversationId = conversation.Id;
        _spec = await SendFileAsync(_conversationId, "規格.pdf", PdfBytes);
        _screenshot = await SendFileAsync(_conversationId, "截圖.png", PngBytes);
    }

    [Test]
    public async Task Create_FileNamesAreResolvedToTheFilesUploadedInThisConversation()
    {
        // Arrange
        var item = Epic() with { Attachments = [new NewItemAttachment("規格.pdf"), new NewItemAttachment(_screenshot.Id.ToString())] };

        // Act
        var created = await CreateInConversationAsync(item);

        // Assert
        var attachments = created.Value.Items[0].Attachments;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(created.Succeeded, Is.True, () => created.Failure?.Message ?? string.Empty);
            Assert.That(attachments.Select(a => a.AttachmentId), Is.EqualTo(new Guid?[] { _spec.Id, _screenshot.Id }));
            Assert.That(attachments.Select(a => a.FileName), Is.EqualTo(new[] { "規格.pdf", "截圖.png" }));
            Assert.That(attachments.Select(a => a.SizeBytes), Is.EqualTo(new long?[] { PdfBytes.Length, PngBytes.Length }));
        }
    }

    [Test]
    public async Task Create_UnknownFile_ListsTheFilesUploadedInThisConversation()
    {
        // Arrange
        var item = Epic() with { Attachments = [new NewItemAttachment("沒有這個.png")] };

        // Act
        var created = await CreateInConversationAsync(item);

        // Assert
        AssertFailure(created, FailureKind.Invalid, AiErrorCodes.FieldInvalid);
        var message = IssueAt(created, "items[0].attachments[0]");
        Assert.That(message, Does.Contain("規格.pdf").And.Contain("截圖.png"));
    }

    [Test]
    public async Task Create_SameFileTwiceOnOneItem_IsRejected()
    {
        // Arrange
        var item = Epic() with { Attachments = [new NewItemAttachment("規格.pdf"), new NewItemAttachment(_spec.Id.ToString())] };

        // Act
        var created = await CreateInConversationAsync(item);

        // Assert
        AssertFailure(created, FailureKind.Invalid, AiErrorCodes.FieldInvalid);
        Assert.That(IssueAt(created, "items[0].attachments[1]"), Does.Contain("規格.pdf"));
    }

    [Test]
    public async Task Create_WithoutConversation_ExplainsThatOnlyFilesFromTheConversationCanBeAttached()
    {
        // Arrange
        var item = Epic() with { Attachments = [new NewItemAttachment("規格.pdf")] };

        // Act
        var created = await CreateAsync(item);

        // Assert
        AssertFailure(created, FailureKind.Invalid, AiErrorCodes.FieldInvalid);
        Assert.That(IssueAt(created, "items[0].attachments[0]"), Does.Contain("對話"));
    }

    [Test]
    public async Task Create_FileFromAnotherConversation_IsNotFound()
    {
        // Arrange
        var other = await H.NewConversationAsync();
        var elsewhere = await SendFileAsync(other.Id, "別的.pdf", PdfBytes);
        var item = Epic() with { Attachments = [new NewItemAttachment(elsewhere.Id.ToString())] };

        // Act
        var created = await CreateInConversationAsync(item);

        // Assert
        AssertFailure(created, FailureKind.Invalid, AiErrorCodes.FieldInvalid);
        Assert.That(IssueAt(created, "items[0].attachments[0]"), Does.Contain("找不到"));
    }

    [Test]
    public async Task Create_MoreAttachmentsThanTheLimitInOneProposal_IsRejected()
    {
        // Arrange：每個項目附兩個，項目數讓合計剛好超過上限。
        var perItem = new[] { new NewItemAttachment("規格.pdf"), new NewItemAttachment("截圖.png") };
        var count = (AiRules.MaxAttachmentsPerNewItemProposal / perItem.Length) + 1;
        var items = Enumerable.Range(0, count).Select(i => new NewItemDraft("bug", $"錯誤 {i}") { Attachments = perItem }).ToArray();

        // Act
        var created = await CreateInConversationAsync(items);

        // Assert
        AssertFailure(created, FailureKind.Invalid, AiErrorCodes.FieldInvalid);
        Assert.That(IssueAt(created, "items"), Does.Contain(AiRules.MaxAttachmentsPerNewItemProposal.ToString(System.Globalization.CultureInfo.InvariantCulture)));
    }

    [Test]
    public async Task Apply_AttachesEachItemsFilesAfterItIsCreated()
    {
        // Arrange
        var proposal = await CreatedInConversationAsync(
            Epic() with { Attachments = [new NewItemAttachment("截圖.png")] },
            Task("備份資料庫") with { Attachments = [new NewItemAttachment("規格.pdf"), new NewItemAttachment("截圖.png")] });

        // Act
        var applied = await Proposals.ApplyAsync(Me, proposal.Id, CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(applied.Succeeded, Is.True, () => applied.Failure?.Message ?? string.Empty);
            Assert.That(applied.Value.Status, Is.EqualTo(NewItemProposalStatus.Applied));
            Assert.That(applied.Value.Error, Is.Null);
            Assert.That(_files.Added.Select(f => (f.Target, f.FileName)), Is.EqualTo(new[] { ("WEB-101", "截圖.png"), ("WEB-102", "規格.pdf"), ("WEB-102", "截圖.png") }));
            Assert.That(_files.Added[1].Content, Is.EqualTo(PdfBytes));
            Assert.That(_files.Added[0].ContentType, Is.EqualTo("image/png"));
        }
    }

    [Test]
    public async Task Apply_AttachmentRejected_KeepsTheCreatedItemAndSaysWhichFileWasNotAttached()
    {
        // Arrange
        var proposal = await CreatedInConversationAsync(Epic() with { Attachments = [new NewItemAttachment("規格.pdf"), new NewItemAttachment("截圖.png")] });
        _files.RejectNext = WorkSamples.Failure(FailureKind.Conflict, WorkErrorCodes.AttachmentLimitReached, "附件已經太多了。");

        // Act
        var applied = await Proposals.ApplyAsync(Me, proposal.Id, CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(applied.Succeeded, Is.True, () => applied.Failure?.Message ?? string.Empty);
            Assert.That(applied.Value.Status, Is.EqualTo(NewItemProposalStatus.Applied));
            Assert.That(applied.Value.CreatedKeys, Is.EqualTo(new[] { "WEB-101" }));
            Assert.That(applied.Value.Error, Does.Contain("WEB-101").And.Contain("規格.pdf").And.Contain("附件已經太多了"));
            Assert.That(applied.Value.Error, Does.Not.Contain("截圖.png"), "後面的檔案照樣附上");
            Assert.That(_files.Added.Select(f => f.FileName), Is.EqualTo(new[] { "截圖.png" }));
        }
    }

    [Test]
    public async Task Apply_AttachingThrows_KeepsTheItemExplainsAndStillCreatesTheNextItem()
    {
        // Arrange
        var proposal = await CreatedInConversationAsync(
            new NewItemDraft("bug", "第一個") { Attachments = [new NewItemAttachment("規格.pdf")] },
            new NewItemDraft("bug", "第二個"));
        _files.ThrowNext = new InvalidOperationException("儲存空間連不上（內部細節）");

        // Act
        var applied = await Proposals.ApplyAsync(Me, proposal.Id, CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(applied.Succeeded, Is.True, () => applied.Failure?.Message ?? string.Empty);
            Assert.That(applied.Value.Status, Is.EqualTo(NewItemProposalStatus.Applied));
            Assert.That(applied.Value.CreatedKeys, Is.EqualTo(new[] { "WEB-101", "WEB-102" }));
            Assert.That(applied.Value.Error, Does.Contain("WEB-101").And.Contain("規格.pdf").And.Not.Contain("內部細節"));
        }
    }

    [Test]
    public async Task Apply_EachAttachedFileRefreshesTheHeartbeat_SoSlowCopyingIsNotReadAsInterrupted()
    {
        // Arrange：兩個檔案各花 4 分鐘，合計超過 5 分鐘，但每附好一個離上一次心跳都不到 5 分鐘。
        var proposal = await CreatedInConversationAsync(Epic() with { Attachments = [new NewItemAttachment("規格.pdf"), new NewItemAttachment("截圖.png")] });
        NewItemProposal? midway = null;
        _files.OnAdd = index =>
        {
            H.Clock.Advance(TimeSpan.FromMinutes(4));
            if (index == 1)
            {
                midway = Proposals.GetAsync(Me, proposal.Id, CancellationToken.None).GetAwaiter().GetResult().Value;
            }
        };

        // Act
        var applied = await Proposals.ApplyAsync(Me, proposal.Id, CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(midway?.Status, Is.EqualTo(NewItemProposalStatus.Applying));
            Assert.That(applied.Value.Status, Is.EqualTo(NewItemProposalStatus.Applied));
            Assert.That(applied.Value.Error, Is.Null);
        }
    }

    [Test]
    public async Task Get_InterruptedAfterTheItemsWereCreated_SaysTheFilesMayNotBeAttached()
    {
        // Arrange：項目都記下了編號，但程序在附檔途中結束，停在「建立中」超過時限。
        var proposal = await CreatedInConversationAsync(Epic() with { Attachments = [new NewItemAttachment("規格.pdf")] });
        await StickInApplyingAsync(proposal.Id, "[\"WEB-101\"]");
        H.Clock.Advance(AiRules.NewItemProposalApplyStale + TimeSpan.FromSeconds(1));

        // Act
        var stale = await Proposals.GetAsync(Me, proposal.Id, CancellationToken.None);

        // Assert
        Assert.That(stale.Value.Error, Does.StartWith("建立的過程中斷了。").And.Contain("檔案可能沒有附上"));
    }

    [Test]
    public async Task Apply_FileDeletedFromStorageAfterTheProposal_KeepsTheItemAndExplains()
    {
        // Arrange
        var proposal = await CreatedInConversationAsync(Epic() with { Attachments = [new NewItemAttachment("規格.pdf")] });
        await H.Store().DeleteAsync(_spec.Id.ToString("D"), CancellationToken.None);

        // Act
        var applied = await Proposals.ApplyAsync(Me, proposal.Id, CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(applied.Value.CreatedKeys, Is.EqualTo(new[] { "WEB-101" }));
            Assert.That(applied.Value.Error, Does.Contain("規格.pdf").And.Contain("找不到"));
            Assert.That(_files.Added, Is.Empty);
        }
    }

    [Test]
    public async Task Apply_ItemNotCreated_ItsFilesAreNotAttached()
    {
        // Arrange
        var proposal = await CreatedInConversationAsync(
            Epic(),
            new NewItemDraft("bug", "沒建立的錯誤") { Attachments = [new NewItemAttachment("規格.pdf")] });
        H.WorkItems.OnCreate = (index, item) => index == 1
            ? WorkSamples.Failure(FailureKind.Invalid, WorkErrorCodes.Forbidden, "欄位不合規定。")
            : ItemSamples.Item($"WEB-{101 + index}", item.Title);

        // Act
        var applied = await Proposals.ApplyAsync(Me, proposal.Id, CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(applied.Value.CreatedKeys, Is.EqualTo(new string?[] { "WEB-101", null }));
            Assert.That(_files.Added, Is.Empty);
        }
    }

    private async Task<AssistantAttachment> SendFileAsync(Guid conversationId, string fileName, byte[] content)
    {
        var uploaded = await H.UploadAsync(fileName, content);
        H.Script.Reply("看到了");
        var started = await H.TryStartAsync(conversationId, "請處理", [uploaded.Id]);
        Assert.That(started.Succeeded, Is.True, () => started.Failure?.Message ?? string.Empty);
        await AssistantHarness.ReadAllAsync(started.Value);
        return uploaded;
    }

    private Task<Result<NewItemProposal>> CreateInConversationAsync(params NewItemDraft[] items) =>
        Creator.CreateAsync(Me, new NewItemProposalDraft("WEB", items) { ConversationId = _conversationId }, CancellationToken.None);

    private async Task<NewItemProposal> CreatedInConversationAsync(params NewItemDraft[] items)
    {
        var created = await CreateInConversationAsync(items);
        Assert.That(created.Succeeded, Is.True, () => created.Failure?.Message + string.Join("；", created.Failure?.Details.Select(d => d.Path + " " + d.Message) ?? []));
        return created.Value;
    }
}
