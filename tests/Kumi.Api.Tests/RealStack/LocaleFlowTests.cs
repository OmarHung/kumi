using System.Net;
using Kumi.Api.Tests.Support;

namespace Kumi.Api.Tests.RealStack;

/// <summary>
/// 語系偏好從 HTTP 一路到資料庫：改了之後 /v1/session 讀得到、Content-Language 跟著變，
/// 登入時（新的工作階段）也帶得出來。整組共用一個資料庫，所以只改自己新增的成員，不動組織的預設語言。
/// </summary>
[TestFixture]
public sealed class LocaleFlowTests : RealStackTestBase
{
    private SignedInClient _owner = null!;

    [OneTimeSetUp]
    public async Task SignInOwnerAsync() => _owner = await SignInAsOwnerAsync();

    [OneTimeTearDown]
    public void SignOutOwner() => _owner.Dispose();

    [Test]
    public async Task SetLocale_PersistsAndShowsUpOnTheSessionAndTheResponseLanguage()
    {
        // Arrange
        var email = RealStackSteps.UniqueEmail("locale");
        await RealStackSteps.CreateMemberAsync(_owner.Client, "Locale Example", email);
        using var member = await SignInAsAsync(email, RealStackSteps.MemberPassword);
        var before = await SessionAsync(member.Client, "ja");

        // Act
        using var put = await member.Client.PutAsync("/v1/account/locale", ApiRequests.Json(new { locale = "fr" }));
        var putData = await ApiRequests.AssertSuccessEnvelopeAsync(put, HttpStatusCode.OK);
        var after = await SessionAsync(member.Client, "ja");
        using var again = await SignInAsAsync(email, RealStackSteps.MemberPassword);
        var fresh = await SessionAsync(again.Client, null);
        using var cleared = await member.Client.PutAsync("/v1/account/locale", ApiRequests.Document("""{"locale":null}"""));
        var afterClear = await SessionAsync(member.Client, "ko");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(before.Preference, Is.Null);
            Assert.That(before.Language, Is.EqualTo("ja"), "沒有偏好時看瀏覽器");
            Assert.That(putData?["localePreference"]?.GetValue<string>(), Is.EqualTo("fr"));
            Assert.That(after.Preference, Is.EqualTo("fr"), "改了之後下一個請求就讀得到");
            Assert.That(after.Language, Is.EqualTo("fr"), "偏好比瀏覽器優先");
            Assert.That(after.OrganizationLocale, Is.EqualTo("zh-Hant"));
            Assert.That(fresh.Preference, Is.EqualTo("fr"), "重新登入也帶得出來");
            Assert.That(fresh.Language, Is.EqualTo("fr"));
            Assert.That(cleared.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That(afterClear.Preference, Is.Null);
            Assert.That(afterClear.Language, Is.EqualTo("ko"));
        }
    }

    [Test]
    public async Task OrganizationEndpoints_MemberCanReadButNotChange_AdminCanChange()
    {
        // Arrange
        var email = RealStackSteps.UniqueEmail("org-locale");
        await RealStackSteps.CreateMemberAsync(_owner.Client, "Org Locale Example", email);
        using var member = await SignInAsAsync(email, RealStackSteps.MemberPassword);

        // Act
        using var read = await member.Client.GetAsync("/v1/organization");
        var profile = await ApiRequests.AssertSuccessEnvelopeAsync(read, HttpStatusCode.OK);
        using var denied = await member.Client.PutAsync("/v1/organization/default-locale", ApiRequests.Json(new { defaultLocale = "de" }));
        using var invalid = await _owner.Client.PutAsync("/v1/organization/default-locale", ApiRequests.Json(new { defaultLocale = "it" }));
        using var same = await _owner.Client.PutAsync("/v1/organization/default-locale", ApiRequests.Json(new { defaultLocale = "zh-Hant" }));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(profile?["defaultLocale"]?.GetValue<string>(), Is.EqualTo("zh-Hant"));
            Assert.That(profile?["timeZone"]?.GetValue<string>(), Is.Not.Empty);
            Assert.That(denied.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden));
            Assert.That(invalid.StatusCode, Is.EqualTo(HttpStatusCode.UnprocessableEntity));
            Assert.That(same.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        }
    }

    private static async Task<(string? Preference, string OrganizationLocale, string? Language)> SessionAsync(HttpClient client, string? acceptLanguage)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, Sessions.Route);
        if (acceptLanguage is not null)
        {
            request.Headers.TryAddWithoutValidation("Accept-Language", acceptLanguage);
        }

        using var response = await client.SendAsync(request);
        var user = (await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK))?["user"];
        return (
            user?["localePreference"]?.GetValue<string>(),
            user!["organizationLocale"]!.GetValue<string>(),
            response.Content.Headers.ContentLanguage.FirstOrDefault());
    }
}
