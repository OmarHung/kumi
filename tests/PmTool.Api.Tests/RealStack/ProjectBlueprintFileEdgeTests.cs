using System.Net;
using System.Text.Json.Nodes;
using PmTool.Api.Tests.Support;
using PmTool.Work;

namespace PmTool.Api.Tests.RealStack;

/// <summary>
/// 藍圖檔的邊界情況（HTTP 這一層，真的資料庫）：檔案裡存不進資料庫的字元，與匯入時自動補上不影響資料的指示。
/// 另開一個類別是因為登入有每分鐘的額度，同一個類別的測試共用它。
/// </summary>
[TestFixture]
public sealed class ProjectBlueprintFileEdgeTests : RealStackTestBase
{
    private static async Task<string> ExportAsync(HttpClient client, string projectKey, string format)
    {
        using var response = await client.GetAsync($"/v1/projects/{projectKey}/blueprint/export?format={format}");
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        return await response.Content.ReadAsStringAsync();
    }

    private static Task<HttpResponseMessage> CreateAsync(HttpClient client, object body) =>
        client.PostAsync("/v1/projects", ApiRequests.Json(body));

    [Test]
    public async Task Create_FileWithNulInAName_Returns422InsteadOfAServerError()
    {
        // Arrange
        using var owner = await SignInAsOwnerAsync();
        await RealStackSteps.CreateProjectAsync(owner.Client, "NULS", "simple_tasks");
        var file = JsonNode.Parse(await ExportAsync(owner.Client, "NULS", "json"))!;
        file["blueprint"]!["workflows"]![0]!["states"]![0]!["name"] = "壞\0名稱";

        // Act
        using var response = await CreateAsync(
            owner.Client, new { key = "NULT", name = "有 NUL", blueprint = new { text = file.ToJsonString(), format = "json" } });
        var details = await ApiRequests.AssertFailureEnvelopeAsync(
            response, HttpStatusCode.UnprocessableEntity, WorkErrorCodes.ProjectBlueprintInvalid);
        var status = await RealStackSteps.StatusOfAsync(owner.Client, "/v1/projects/NULT");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(details.Select(d => d?["path"]?.GetValue<string>()), Has.Some.Contain("/states/0/name"));
            Assert.That(status, Is.EqualTo(HttpStatusCode.NotFound));
        }
    }

    [Test]
    public async Task Import_FileThatDropsAnEmptyStateAndFieldWithoutInstructions_IsProposedAndApplied()
    {
        // Arrange：沒有任何項目，檔案不必寫 migrations，伺服器替它補上。
        using var owner = await SignInAsOwnerAsync();
        await RealStackSteps.CreateProjectAsync(owner.Client, "FILL", "simple_tasks");
        var file = JsonNode.Parse(await ExportAsync(owner.Client, "FILL", "json"))!;
        var blueprint = file["blueprint"]!;
        var states = blueprint["workflows"]![0]!["states"]!.AsArray();
        states.Remove(states.Single(state => state!["key"]!.GetValue<string>() == "doing"));
        var fields = blueprint["fields"]!.AsArray();
        fields.Remove(fields.Single(field => field!["key"]!.GetValue<string>() == "notes"));
        var typeFields = blueprint["itemTypes"]![0]!["fields"]!.AsArray();
        typeFields.Remove(typeFields.Single(field => field!.GetValue<string>() == "notes"));

        // Act
        using var response = await owner.Client.PostAsync(
            "/v1/projects/FILL/changesets/import", ApiRequests.Json(new { blueprint = new { text = file.ToJsonString(), format = "json" } }));
        var proposed = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.Created);
        await ChangeSetSteps.AppliedAsync(owner.Client, "FILL", ChangeSetSteps.NumberOf(proposed));
        var after = await RealStackSteps.GetAsync(owner.Client, "/v1/projects/FILL");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(after["project"]?["blueprintVersion"]?.GetValue<long>(), Is.EqualTo(2));
            Assert.That(
                after["blueprint"]?["workflows"]?[0]?["states"]?.AsArray().Select(state => state?["key"]?.GetValue<string>()),
                Is.EqualTo(new[] { "todo", "done" }));
        }
    }
}
