using System.Net;
using System.Runtime.Versioning;
using Kumi.Api.Tests.Support;

namespace Kumi.Api.Tests;

/// <summary>/v1 的回應帶網頁的建置編號，讓還開著的舊分頁知道伺服器已經換版。</summary>
[TestFixture]
public sealed class WebBuildHeaderTests
{
    private const string Header = "X-Kumi-Build";
    private const string Build = "0123456789abcdef";

    private static string IndexWithBuild(string content) =>
        $"<!doctype html><head><meta name=\"kumi-build\" content=\"{content}\"></head><div id=\"root\"></div>";

    private static ApiFactory CreateFactory(string? indexHtml)
    {
        var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        if (indexHtml is not null)
        {
            File.WriteAllText(Path.Combine(factory.WebRoot, "index.html"), indexHtml);
        }

        return factory;
    }

    private static string? BuildOf(HttpResponseMessage response) =>
        response.Headers.TryGetValues(Header, out var values) ? values.Single() : null;

    [TestCase("GET", "/v1/session", HttpStatusCode.Unauthorized)]
    [TestCase("GET", "/v1/no-such-route", HttpStatusCode.NotFound)]
    [TestCase("DELETE", "/v1/session", HttpStatusCode.OK)]
    public async Task ApiResponse_WithValidBuildMeta_CarriesBuildHeader(string method, string route, HttpStatusCode expected)
    {
        // Arrange
        using var factory = CreateFactory(IndexWithBuild(Build));
        using var client = factory.CreateApiClient();

        // Act
        using var response = await client.SendAsync(new HttpRequestMessage(new HttpMethod(method), route));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(expected));
            Assert.That(BuildOf(response), Is.EqualTo(Build));
        }
    }

    [Test]
    public async Task NonApiResponse_WithValidBuildMeta_DoesNotCarryBuildHeader()
    {
        // Arrange
        using var factory = CreateFactory(IndexWithBuild(Build));
        using var client = factory.CreateClient();

        // Act
        using var response = await client.GetAsync("/health");

        // Assert
        Assert.That(BuildOf(response), Is.Null);
    }

    [Test]
    public async Task ApiResponse_WithoutIndexHtml_DoesNotCarryBuildHeader()
    {
        // Arrange：只跑 API 的開發環境
        using var factory = CreateFactory(null);
        using var client = factory.CreateClient();

        // Act
        using var response = await client.GetAsync("/v1/session");

        // Assert
        Assert.That(BuildOf(response), Is.Null);
    }

    [Test]
    public async Task ApiResponse_WithoutBuildMeta_DoesNotCarryBuildHeader()
    {
        // Arrange
        using var factory = CreateFactory("<!doctype html><title>kumi</title>");
        using var client = factory.CreateClient();

        // Act
        using var response = await client.GetAsync("/v1/session");

        // Assert
        Assert.That(BuildOf(response), Is.Null);
    }

    [TestCase("")]
    [TestCase("0123456789ABCDEF")]
    [TestCase("0123456789abcde")]
    [TestCase("0123456789abcdef0")]
    [TestCase("not-a-build-value")]
    public async Task ApiResponse_WithMalformedBuildMeta_DoesNotCarryBuildHeader(string content)
    {
        // Arrange：meta 是檔案裡的字串，格式不合格一律當作沒有，免得把任意內容寫進標頭
        using var factory = CreateFactory(IndexWithBuild(content));
        using var client = factory.CreateClient();

        // Act
        using var response = await client.GetAsync("/v1/session");

        // Assert
        Assert.That(BuildOf(response), Is.Null);
    }

    [Test]
    public async Task ApiResponse_AfterIndexHtmlIsReplaced_CarriesTheNewBuild()
    {
        // Arrange：升級時換掉 wwwroot 的檔案，標頭要跟著變，不能一直是第一次讀到的
        const string newer = "fedcba9876543210";
        using var factory = CreateFactory(IndexWithBuild(Build));
        using var client = factory.CreateClient();
        using var first = await client.GetAsync("/v1/session");

        // Act
        var path = Path.Combine(factory.WebRoot, "index.html");
        File.WriteAllText(path, IndexWithBuild(newer) + "<!-- 長度不同 -->");
        File.SetLastWriteTimeUtc(path, DateTime.UtcNow.AddMinutes(1));
        using var second = await client.GetAsync("/v1/session");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(BuildOf(first), Is.EqualTo(Build));
            Assert.That(BuildOf(second), Is.EqualTo(newer));
        }
    }

    [Test]
    public async Task ApiResponse_WhenServerErrorOccurs_StillCarriesBuildHeader()
    {
        // Arrange：驗證器丟例外，端點回 500 的信封
        var validator = FakeBlueprintValidator.Throwing(new InvalidOperationException("boom"));
        using var factory = new ApiFactory(validator);
        File.WriteAllText(Path.Combine(factory.WebRoot, "index.html"), IndexWithBuild(Build));
        using var client = factory.CreateClient();

        // Act
        using var response = await client.PostAsync(ApiRequests.BlueprintRoute, ApiRequests.Document("{}"));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.InternalServerError));
            Assert.That(BuildOf(response), Is.EqualTo(Build));
        }
    }

    [Test]
    [UnsupportedOSPlatform("windows")]
    public async Task ApiResponse_WhenIndexHtmlCannotBeRead_OmitsHeaderAndRecoversOnNextRequest()
    {
        // Arrange：檔案被鎖成不可讀（UnauthorizedAccessException），不能讓 API 失敗，也不能把失敗記住
        if (OperatingSystem.IsWindows())
        {
            Assert.Ignore("用檔案權限製造讀取失敗，Windows 上不適用。");
        }

        using var factory = CreateFactory(IndexWithBuild(Build));
        using var client = factory.CreateClient();
        var path = Path.Combine(factory.WebRoot, "index.html");
        File.SetUnixFileMode(path, UnixFileMode.None);

        // Act
        using var broken = await client.GetAsync("/v1/session");
        File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserWrite);
        using var recovered = await client.GetAsync("/v1/session");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(broken.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized));
            Assert.That(BuildOf(broken), Is.Null);
            Assert.That(BuildOf(recovered), Is.EqualTo(Build));
        }
    }
}
