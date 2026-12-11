using System.Net;
using Kumi.Api.Tests.Support;
using Kumi.Work;

namespace Kumi.Api.Tests.RealStack;

/// <summary>歷史匯入與同步的請求內文（真的模組）：陣列裡的 null 一筆是 422 history.invalid，指到那一筆，不是 500。</summary>
[TestFixture]
public sealed class HistorySyncFlowTests : RealStackTestBase
{
    [TestCase("items", """{"source":"monday","rows":[null]}""", "rows/0", "HSA")]
    [TestCase("comments", """{"source":"monday","comments":[null]}""", "comments/0", "HSB")]
    [TestCase("item-updates", """{"source":"monday","updates":[null]}""", "updates/0", "HSC")]
    [TestCase("item-deletions", """{"source":"monday","deletions":[null]}""", "deletions/0", "HSD")]
    [TestCase("comment-edits", """{"source":"monday","edits":[null]}""", "edits/0", "HSE")]
    [TestCase("comment-deletions", """{"source":"monday","deletions":[null]}""", "deletions/0", "HSF")]
    public async Task NullRowInTheArray_Returns422HistoryInvalidWithThePathOfThatRow(string route, string json, string path, string key)
    {
        // Arrange
        using var owner = await SignInAsOwnerAsync();
        await RealStackSteps.CreateProjectAsync(owner.Client, key, "simple_tasks");
        using var created = await owner.Client.PostAsync(
            "/v1/account/tokens", ApiRequests.Json(new { name = "同步測試", scopes = new[] { "items:write" }, expiresInDays = 30 }));
        var secret = (await ApiRequests.AssertSuccessEnvelopeAsync(created, HttpStatusCode.Created))!["secret"]!.GetValue<string>();
        using var cli = Factory.CreateClient();
        using var request = AccessTokenAuthenticationTests.Bearer(HttpMethod.Post, $"/v1/projects/{key}/history/{route}", secret);
        request.Content = new StringContent(json, System.Text.Encoding.UTF8, "application/json");

        // Act
        using var response = await cli.SendAsync(request);

        // Assert
        var details = await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.UnprocessableEntity, WorkErrorCodes.HistoryInvalid);
        Assert.That(details.Select(d => d?["path"]?.GetValue<string>()), Is.EqualTo(new[] { path }));
    }
}
