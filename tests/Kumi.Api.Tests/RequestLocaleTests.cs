using System.Globalization;
using System.Net;
using Microsoft.AspNetCore.Http;
using Kumi.Api.Hosting;
using Kumi.Api.Security;
using Kumi.Api.Tests.Support;
using Kumi.Identity;

namespace Kumi.Api.Tests;

/// <summary>請求的語系：個人偏好 → Accept-Language → 組織的預設；沒登入的是 Accept-Language → 原文。</summary>
[TestFixture]
[NonParallelizable]
public sealed class RequestLocaleTests
{
    private static AuthenticatedUser User(string? preference, string organizationLocale) =>
        TestUsers.Member with { LocalePreference = preference, OrganizationLocale = organizationLocale };

    private static DefaultHttpContext Context(AuthenticatedUser? user, string? acceptLanguage)
    {
        var context = new DefaultHttpContext();
        if (user is not null)
        {
            context.User = SessionPrincipal.Create(user, "token");
        }

        if (acceptLanguage is not null)
        {
            context.Request.Headers.AcceptLanguage = acceptLanguage;
        }

        return context;
    }

    [TestCase("ko", "ja", "de", "ko", TestName = "Preference wins over browser and organization")]
    [TestCase(null, "ja", "de", "ja", TestName = "Browser wins over organization when no preference")]
    [TestCase(null, null, "de", "de", TestName = "Organization is the last resort")]
    [TestCase(null, "it, pt;q=0.5", "es", "es", TestName = "Unsupported browser languages fall through to organization")]
    [TestCase("klingon", "fr", "de", "fr", TestName = "Broken preference is treated as unset")]
    [TestCase(null, null, "xx", "zh-Hant", TestName = "Broken organization locale falls back to the source")]
    public void Resolve_ForSignedInUser_FollowsPreferenceBrowserOrganization(
        string? preference, string? acceptLanguage, string organizationLocale, string expected)
    {
        // Arrange
        var context = Context(User(preference, organizationLocale), acceptLanguage);

        // Act
        var locale = RequestLocale.Resolve(context);

        // Assert
        Assert.That(locale, Is.EqualTo(expected));
    }

    [TestCase("en-US,en;q=0.9", "en")]
    [TestCase("fr;q=0.4, ja;q=0.8, de;q=0.8", "ja")]
    [TestCase("zh-CN,zh;q=0.9", "zh-Hans")]
    [TestCase("it", "zh-Hant")]
    [TestCase(null, "zh-Hant")]
    public void Resolve_ForAnonymous_UsesAcceptLanguageThenTheSource(string? acceptLanguage, string expected) =>
        Assert.That(RequestLocale.Resolve(Context(null, acceptLanguage)), Is.EqualTo(expected));

    [Test]
    public async Task Invoke_SetsOnlyTheUiCultureForTheRestOfThePipelineAndPutsTheLocaleInTheFeature()
    {
        // Arrange
        var context = Context(User("ja", "de"), null);
        var originalCulture = CultureInfo.CurrentCulture;
        var originalUiCulture = CultureInfo.CurrentUICulture;
        CultureInfo? seenUi = null;
        CultureInfo? seenCulture = null;
        string? seenFeature = null;

        // Act
        await RequestLocale.InvokeAsync(context, ctx =>
        {
            seenUi = CultureInfo.CurrentUICulture;
            seenCulture = CultureInfo.CurrentCulture;
            seenFeature = ctx.Features.Get<IRequestLocaleFeature>()?.Locale;
            return Task.CompletedTask;
        });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(seenUi?.Name, Is.EqualTo("ja"));
            Assert.That(seenCulture, Is.SameAs(originalCulture), "數字與日期的格式不跟著語系");
            Assert.That(seenFeature, Is.EqualTo("ja"));
            Assert.That(context.Features.Get<IRequestLocaleFeature>()?.Locale, Is.EqualTo("ja"), "之後的中介層回頭讀也讀得到");
            Assert.That(CultureInfo.CurrentUICulture, Is.SameAs(originalUiCulture), "請求結束後還原");
        }
    }

    [Test]
    public async Task Response_CarriesContentLanguageAndVaryOnApiRoutes()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = factory.CreateApiClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, "/v1/session");
        request.Headers.TryAddWithoutValidation("Accept-Language", "ko-KR,ko;q=0.9,en;q=0.5");

        // Act
        using var response = await client.SendAsync(request);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized));
            Assert.That(response.Content.Headers.ContentLanguage, Is.EqualTo(new[] { "ko" }), "401 的信封也帶");
            Assert.That(response.Headers.Vary, Does.Contain("Accept-Language"));
        }
    }

    [Test]
    public async Task Response_ForSignedInUser_FollowsThePreferenceAndTheOrganizationFallback()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var before = await client.GetAsync(Sessions.Route);
        (await client.PutAsync("/v1/organization/default-locale", ApiRequests.Json(new { defaultLocale = "es" }))).Dispose();
        using var organization = await client.GetAsync(Sessions.Route);
        (await client.PutAsync("/v1/account/locale", ApiRequests.Json(new { locale = "en" }))).Dispose();
        using var preferred = await client.GetAsync(Sessions.Route);
        using var preferredWithBrowser = await SendWithAcceptLanguageAsync(client, "ja");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(before.Content.Headers.ContentLanguage, Is.EqualTo(new[] { "zh-Hant" }));
            Assert.That(organization.Content.Headers.ContentLanguage, Is.EqualTo(new[] { "es" }));
            Assert.That(preferred.Content.Headers.ContentLanguage, Is.EqualTo(new[] { "en" }));
            Assert.That(preferredWithBrowser.Content.Headers.ContentLanguage, Is.EqualTo(new[] { "en" }), "個人偏好比瀏覽器優先");
        }
    }

    [Test]
    public async Task Cookie_IsReissuedOnceAfterThePreferenceChangesAndNotOnLaterRequests()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);
        using var unchanged = await client.GetAsync(Sessions.Route);

        // Act
        (await client.PutAsync("/v1/account/locale", ApiRequests.Json(new { locale = "ko" }))).Dispose();
        using var reissued = await client.GetAsync(Sessions.Route);
        using var after = await client.GetAsync(Sessions.Route);
        using var afterAgain = await client.GetAsync(Sessions.Route);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(Sessions.SetCookieLineOf(unchanged), Is.Null, "偏好沒變時不換發");
            Assert.That(Sessions.SetCookieLineOf(reissued), Is.Not.Null, "偏好變了，下一個請求換發");
            Assert.That(Sessions.SetCookieLineOf(after), Is.Null, "換發之後連續的請求不再帶");
            Assert.That(Sessions.SetCookieLineOf(afterAgain), Is.Null);
            Assert.That(after.Content.Headers.ContentLanguage, Is.EqualTo(new[] { "ko" }));
        }
    }

    [Test]
    public async Task Response_ForAccessTokenRequest_FollowsThePersonalPreference()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using (var signedIn = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Member))
        {
            (await signedIn.PutAsync("/v1/account/locale", ApiRequests.Json(new { locale = "ko" }))).Dispose();
        }

        var secret = factory.Modules.AccessTokens.Issue(TestUsers.Member, AccessTokenScope.ItemsRead);
        using var client = factory.CreateClient();
        using var request = AccessTokenAuthenticationTests.Bearer(HttpMethod.Get, Sessions.Route, secret);
        request.Headers.TryAddWithoutValidation("Accept-Language", "ja");

        // Act
        using var response = await client.SendAsync(request);

        // Assert
        Assert.That(response.Content.Headers.ContentLanguage, Is.EqualTo(new[] { "ko" }), "個人偏好比瀏覽器優先");
    }

    [TestCase("/v1/projects")]
    [TestCase("/v1/account/locale")]
    public async Task Response_ForUnauthenticatedProtectedEndpoint_StillCarriesContentLanguage(string route)
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = factory.CreateApiClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, route);
        request.Headers.TryAddWithoutValidation("Accept-Language", "de");

        // Act
        using var response = await client.SendAsync(request);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That((int)response.StatusCode, Is.EqualTo(401).Or.EqualTo(405));
            Assert.That(response.Content.Headers.ContentLanguage, Is.EqualTo(new[] { "de" }));
            Assert.That(response.Headers.Vary, Does.Contain("Accept-Language"));
        }
    }

    private static async Task<HttpResponseMessage> SendWithAcceptLanguageAsync(HttpClient client, string acceptLanguage)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, Sessions.Route);
        request.Headers.TryAddWithoutValidation("Accept-Language", acceptLanguage);
        return await client.SendAsync(request);
    }
}
