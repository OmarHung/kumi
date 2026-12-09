using System.Net;
using System.Text.Json.Nodes;
using Kumi.Api.Tests.Support;

namespace Kumi.Api.Tests;

/// <summary>語系偏好與組織的預設語言的端點：形狀、錯誤與對 /v1/session 的效果。</summary>
[TestFixture]
public sealed class LocaleEndpointTests
{
    private const string LocaleRoute = "/v1/account/locale";
    private const string OrganizationRoute = "/v1/organization";
    private const string DefaultLocaleRoute = "/v1/organization/default-locale";

    [Test]
    public async Task SetLocale_ThenSession_ShowsThePreference()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);

        // Act
        using var response = await client.PutAsync(LocaleRoute, ApiRequests.Json(new { locale = "ja" }));
        var data = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);
        using var session = await client.GetAsync(Sessions.Route);
        var user = (await ApiRequests.AssertSuccessEnvelopeAsync(session, HttpStatusCode.OK))?["user"];

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(JsonNode.DeepEquals(data, new JsonObject { ["localePreference"] = "ja" }), Is.True, data?.ToJsonString());
            Assert.That(user?["localePreference"]?.GetValue<string>(), Is.EqualTo("ja"));
            Assert.That(user?["organizationLocale"]?.GetValue<string>(), Is.EqualTo("zh-Hant"));
            Assert.That(session.Headers.Contains("Set-Cookie"), Is.True, "偏好變了，票證跟著換發");
        }
    }

    [Test]
    public async Task SetLocale_WithNull_ClearsThePreference()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);
        (await client.PutAsync(LocaleRoute, ApiRequests.Json(new { locale = "ko" }))).Dispose();

        // Act
        using var response = await client.PutAsync(LocaleRoute, ApiRequests.Document("""{"locale":null}"""));
        var data = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);
        using var session = await client.GetAsync(Sessions.Route);
        var user = (await ApiRequests.AssertSuccessEnvelopeAsync(session, HttpStatusCode.OK))?["user"];

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(data?["localePreference"], Is.Null);
            Assert.That(data?.AsObject().ContainsKey("localePreference"), Is.True);
            Assert.That(user?["localePreference"], Is.Null);
        }
    }

    [TestCase("en-GB")]
    [TestCase("pseudo")]
    [TestCase("")]
    public async Task SetLocale_Unsupported_Returns422WithThePath(string locale)
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);

        // Act
        using var response = await client.PutAsync(LocaleRoute, ApiRequests.Json(new { locale }));

        // Assert
        var details = await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.UnprocessableEntity, "locale.unsupported");
        Assert.That(details[0]?["path"]?.GetValue<string>(), Is.EqualTo("locale"));
    }

    [TestCase("{}")]
    [TestCase("""{"locale":5}""")]
    public async Task SetLocale_WithoutAStringOrNullLocale_Returns422AndChangesNothing(string body)
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);
        (await client.PutAsync(LocaleRoute, ApiRequests.Json(new { locale = "ko" }))).Dispose();

        // Act
        using var response = await client.PutAsync(LocaleRoute, ApiRequests.Document(body));
        var details = await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.UnprocessableEntity, "locale.unsupported");
        using var session = await client.GetAsync(Sessions.Route);
        var user = (await ApiRequests.AssertSuccessEnvelopeAsync(session, HttpStatusCode.OK))?["user"];

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(details[0]?["path"]?.GetValue<string>(), Is.EqualTo("locale"));
            Assert.That(user?["localePreference"]?.GetValue<string>(), Is.EqualTo("ko"), "沒有清掉偏好");
        }
    }

    [Test]
    public async Task SetLocale_WithAMisspelledField_IsRejectedAndChangesNothing()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);
        (await client.PutAsync(LocaleRoute, ApiRequests.Json(new { locale = "ko" }))).Dispose();

        // Act
        using var response = await client.PutAsync(LocaleRoute, ApiRequests.Document("""{"locael":"ja"}"""));
        using var session = await client.GetAsync(Sessions.Route);
        var user = (await ApiRequests.AssertSuccessEnvelopeAsync(session, HttpStatusCode.OK))?["user"];

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest), "不認得的屬性，框架就擋");
            Assert.That(user?["localePreference"]?.GetValue<string>(), Is.EqualTo("ko"));
        }
    }

    [Test]
    public async Task SetLocale_WithoutSignIn_Returns401()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = factory.CreateApiClient();

        // Act
        using var response = await client.PutAsync(LocaleRoute, ApiRequests.Json(new { locale = "en" }));

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized));
    }

    [Test]
    public async Task GetOrganization_ReturnsTheProfile()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);

        // Act
        using var response = await client.GetAsync(OrganizationRoute);
        var data = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);

        // Assert
        var expected = new JsonObject
        {
            ["organizationId"] = TestUsers.OrganizationId,
            ["name"] = TestUsers.OrganizationName,
            ["timeZone"] = "Asia/Taipei",
            ["defaultLocale"] = "zh-Hant",
        };
        Assert.That(JsonNode.DeepEquals(data, expected), Is.True, data?.ToJsonString());
    }

    [Test]
    public async Task SetDefaultLocale_ByOwner_ChangesItAndTheSessionShowsIt()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.PutAsync(DefaultLocaleRoute, ApiRequests.Json(new { defaultLocale = "fr" }));
        var data = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);
        using var session = await client.GetAsync(Sessions.Route);
        var user = (await ApiRequests.AssertSuccessEnvelopeAsync(session, HttpStatusCode.OK))?["user"];

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(data?["defaultLocale"]?.GetValue<string>(), Is.EqualTo("fr"));
            Assert.That(data?["name"]?.GetValue<string>(), Is.EqualTo(TestUsers.OrganizationName));
            Assert.That(user?["organizationLocale"]?.GetValue<string>(), Is.EqualTo("fr"));
        }
    }

    [Test]
    public async Task SetDefaultLocale_ByMember_Returns403()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);

        // Act
        using var response = await client.PutAsync(DefaultLocaleRoute, ApiRequests.Json(new { defaultLocale = "fr" }));

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.Forbidden, "person.forbidden");
    }

    [TestCase("""{"defaultLocale":"it"}""")]
    [TestCase("""{"defaultLocale":null}""")]
    public async Task SetDefaultLocale_Unsupported_Returns422WithThePath(string body)
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.PutAsync(DefaultLocaleRoute, ApiRequests.Document(body));

        // Assert
        var details = await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.UnprocessableEntity, "locale.unsupported");
        Assert.That(details[0]?["path"]?.GetValue<string>(), Is.EqualTo("defaultLocale"));
    }
}
