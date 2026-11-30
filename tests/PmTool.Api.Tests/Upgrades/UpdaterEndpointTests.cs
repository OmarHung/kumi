using System.Net;
using System.Text;
using Microsoft.Extensions.DependencyInjection;
using PmTool.Api.Tests.Support;
using PmTool.Identity;
using PmTool.Api.Upgrades;
using static PmTool.Api.Tests.AccessTokenAuthenticationTests;
using static PmTool.Api.Tests.Upgrades.UpgradeTestApi;

namespace PmTool.Api.Tests.Upgrades;

/// <summary>更新程式的心跳（<c>/v1/updater/heartbeat</c>）：機器憑證、表單格式、回應文字、失敗額度。</summary>
[TestFixture]
[Parallelizable(ParallelScope.All)]
public sealed class UpdaterEndpointTests
{
    private const string RunId = "0190a000-0000-7000-8000-0000000000c1";

    private static string RunForm(string state = "running") =>
        IdleForm + $"&runId={RunId}&runFrom=0.1.0&runTo=0.2.0&runState={state}&runStartedAt=1795000000";

    [Test]
    public async Task Heartbeat_ValidCredentialAndForm_Returns200PlainTextWithTheServerVersionAndNoAction()
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = factory.CreateClient();

        // Act
        using var response = await client.SendAsync(Heartbeat(UpdaterToken, IdleForm));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That(response.Content.Headers.ContentType?.ToString(), Is.EqualTo("text/plain; charset=utf-8"));
            Assert.That(await response.Content.ReadAsStringAsync(), Is.EqualTo("serverVersion=0.1.0\naction=none\n"));
        }
    }

    [Test]
    public async Task Heartbeat_NoTokenConfigured_Is404EvenWithAnyCredential()
    {
        // Arrange
        using var factory = CreateFactory(withToken: false);
        using var client = factory.CreateClient();

        // Act
        using var response = await client.SendAsync(Heartbeat(UpdaterToken, IdleForm));
        using var anonymous = await client.SendAsync(Heartbeat(null, IdleForm));

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.NotFound, ApiErrorCodes.NotFound);
        Assert.That(anonymous.StatusCode, Is.EqualTo(HttpStatusCode.NotFound));
    }

    [TestCase(null)]
    [TestCase("")]
    [TestCase("kup_wrong")]
    [TestCase("pmt_something")]
    [TestCase("kha_something")]
    [TestCase("kup_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb")]
    public async Task Heartbeat_WrongOrMissingCredential_Is401_AndNothingIsRecorded(string? token)
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = factory.CreateClient();

        // Act
        using var response = await client.SendAsync(Heartbeat(token, IdleForm));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.Unauthorized, ApiErrorCodes.AuthRequired);
            Assert.That(factory.Services.GetRequiredService<UpgradeCoordinator>().Snapshot().LastSeenAt, Is.Null);
        }
    }

    [Test]
    public async Task Heartbeat_TheCredentialIsAFixedLengthPrefixOfTheRealOne_Is401()
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = factory.CreateClient();

        // Act
        using var shorter = await client.SendAsync(Heartbeat(UpdaterToken[..^1], IdleForm));
        using var longer = await client.SendAsync(Heartbeat(UpdaterToken + "a", IdleForm));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(shorter.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized));
            Assert.That(longer.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized));
        }
    }

    [Test]
    public async Task Heartbeat_SessionCookieInsteadOfTheCredential_Is401()
    {
        // Arrange：擁有者的登入不能代替機器憑證。
        using var factory = CreateFactory();
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.SendAsync(Heartbeat(null, IdleForm));

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized));
    }

    [Test]
    public async Task Heartbeat_RepeatedWrongCredentials_AreCountedInTheirOwnBucketAndEventuallyBlocked()
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = factory.CreateClient();
        for (var attempt = 0; attempt < ApiLimits.BearerFailuresPerWindow; attempt++)
        {
            (await client.SendAsync(Heartbeat("kup_wrong", IdleForm))).Dispose();
        }

        // Act：額度用完之後，連對的憑證也先被擋（查之前先看這個來源猜錯幾次）。
        using var blocked = await client.SendAsync(Heartbeat(UpdaterToken, IdleForm));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            await ApiRequests.AssertErrorEnvelopeAsync(blocked, HttpStatusCode.TooManyRequests, ApiErrorCodes.RateLimited);
            Assert.That(blocked.Headers.RetryAfter, Is.Not.Null);
        }
    }

    [Test]
    public async Task Heartbeat_UpdaterFailuresDoNotBlockPeopleTokensFromTheSameAddress()
    {
        // Arrange
        using var factory = CreateFactory();
        var secret = factory.Modules.AccessTokens.Issue(TestUsers.Owner, AccessTokenScope.ItemsRead);
        using var client = factory.CreateClient();
        for (var attempt = 0; attempt < ApiLimits.BearerFailuresPerWindow + 2; attempt++)
        {
            (await client.SendAsync(Heartbeat("kup_wrong", IdleForm))).Dispose();
        }

        // Act
        using var response = await client.SendAsync(Bearer(HttpMethod.Get, "/v1/projects", secret));

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK));
    }

    [Test]
    public async Task Heartbeat_WrongCredential_LogsWarningWithoutTheCredential()
    {
        // Arrange
        var logs = new CapturingLoggerProvider();
        using var factory = CreateFactory(logs: logs);
        using var client = factory.CreateClient();
        const string attempt = "kup_super-secret-guess";

        // Act
        (await client.SendAsync(Heartbeat(attempt, IdleForm))).Dispose();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(logs.Entries.Any(entry => entry.Level == Microsoft.Extensions.Logging.LogLevel.Warning && entry.Category == "PmTool.Api.Upgrades"), Is.True);
            Assert.That(logs.Lines, Has.None.Contains("super-secret-guess"));
        }
    }

    [Test]
    public async Task Heartbeat_EverySecondForAWhile_IsNeverStoppedByTheGeneralRateLimit()
    {
        // Arrange：執行中每 5 秒一次（每分鐘 12 次）；這裡一口氣送得比它多得多。
        using var factory = CreateFactory();
        using var client = factory.CreateClient();

        // Act
        var statuses = new List<HttpStatusCode>();
        for (var beat = 0; beat < 40; beat++)
        {
            using var response = await client.SendAsync(Heartbeat(UpdaterToken, IdleForm));
            statuses.Add(response.StatusCode);
        }

        // Assert
        Assert.That(statuses, Is.All.EqualTo(HttpStatusCode.OK));
    }

    [Test]
    public async Task Heartbeat_WrongContentType_Is415()
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = factory.CreateClient();

        // Act
        using var json = await client.SendAsync(Heartbeat(UpdaterToken, "{\"protocol\":1}", "application/json"));
        using var plain = await client.SendAsync(Heartbeat(UpdaterToken, IdleForm, "text/plain"));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(json.StatusCode, Is.EqualTo(HttpStatusCode.UnsupportedMediaType));
            Assert.That(plain.StatusCode, Is.EqualTo(HttpStatusCode.UnsupportedMediaType));
        }
    }

    [Test]
    public async Task Heartbeat_BodyOverFourKiB_Is413AndNothingIsRecorded()
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = factory.CreateClient();
        var form = IdleForm + "&padding=" + new string('a', UpgradeRules.MaxHeartbeatBodyBytes);

        // Act
        using var response = await client.SendAsync(Heartbeat(UpdaterToken, form));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.RequestEntityTooLarge));
            Assert.That(factory.Services.GetRequiredService<UpgradeCoordinator>().Snapshot().LastSeenAt, Is.Null);
        }
    }

    [Test]
    public async Task Heartbeat_BodyExactlyFourKiB_IsAccepted()
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = factory.CreateClient();
        var prefix = IdleForm + "&padding=";
        var form = prefix + new string('a', UpgradeRules.MaxHeartbeatBodyBytes - prefix.Length);

        // Act
        using var response = await client.SendAsync(Heartbeat(UpdaterToken, form));

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK));
    }

    [TestCase("protocol=2&installState=ready", "protocol")]
    [TestCase("installState=ready", "protocol")]
    [TestCase("protocol=1&installState=melted", "installState")]
    [TestCase("protocol=1&installState=ready&installedVersion=1.2", "installedVersion")]
    [TestCase("protocol=1&installState=ready&runId=" + RunId, "runFrom")]
    [TestCase("protocol=1&installState=ready&runState=running", "runState")]
    [TestCase("protocol=1&installState=ready&protocol=1", "body")]
    public async Task Heartbeat_BadField_Is400NamingTheFieldAndNothingIsRecorded(string form, string field)
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = factory.CreateClient();

        // Act
        using var response = await client.SendAsync(Heartbeat(UpdaterToken, form));

        // Assert
        var details = await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.BadRequest, ApiErrorCodes.BadRequest);
        using (Assert.EnterMultipleScope())
        {
            Assert.That(details.Single()!["path"]!.GetValue<string>(), Is.EqualTo(field));
            Assert.That(factory.Services.GetRequiredService<UpgradeCoordinator>().Snapshot().LastSeenAt, Is.Null, "格式不對的心跳什麼都不記");
        }
    }

    [Test]
    public async Task Heartbeat_BadFieldValue_IsNotEchoedBack()
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = factory.CreateClient();

        // Act
        using var response = await client.SendAsync(Heartbeat(UpdaterToken, "protocol=1&installState=%3Cscript%3Ealert(1)%3C/script%3E"));

        // Assert
        Assert.That(await response.Content.ReadAsStringAsync(), Does.Not.Contain("script"));
    }

    [Test]
    public async Task Heartbeat_RequestPending_HandsItOutUntilTheUpdaterReportsTheRun()
    {
        // Arrange
        using var factory = CreateFactory();
        var coordinator = factory.Services.GetRequiredService<UpgradeCoordinator>();
        using var client = factory.CreateClient();
        await BeatAsync(client);
        var requestId = coordinator.RequestUpgrade(new SemanticVersion(0, 2, 0), true, new UpgradeRequester(Guid.NewGuid(), "Owner Example")).RequestId!.Value;

        // Act
        var first = await BeatAsync(client);
        var second = await BeatAsync(client);
        var adopted = await BeatAsync(client, IdleForm + $"&runId={requestId}&runFrom=0.1.0&runTo=0.2.0&runState=running&runStep=preflight&runStartedAt=1795000000");
        var after = await BeatAsync(client, IdleForm + $"&runId={requestId}&runFrom=0.1.0&runTo=0.2.0&runState=running&runStep=backup&runStartedAt=1795000000");

        // Assert
        var upgradeReply = $"serverVersion=0.1.0\naction=upgrade\nrequest={requestId}\nversion=0.2.0\n";
        using (Assert.EnterMultipleScope())
        {
            Assert.That(first, Is.EqualTo(upgradeReply));
            Assert.That(second, Is.EqualTo(upgradeReply), "還沒回報那個執行就一直給");
            Assert.That(adopted, Is.EqualTo("serverVersion=0.1.0\naction=none\n"));
            Assert.That(after, Is.EqualTo("serverVersion=0.1.0\naction=none\n"));
            Assert.That(coordinator.Snapshot().Run!.Step, Is.EqualTo("backup"));
        }
    }

    [Test]
    public async Task Heartbeat_WhileAnotherRunIsRunning_DoesNotHandOutTheRequest()
    {
        // Arrange
        using var factory = CreateFactory();
        var coordinator = factory.Services.GetRequiredService<UpgradeCoordinator>();
        using var client = factory.CreateClient();
        await BeatAsync(client);
        coordinator.RequestUpgrade(new SemanticVersion(0, 2, 0), true, new UpgradeRequester(Guid.NewGuid(), "Owner Example"));

        // Act
        var reply = await BeatAsync(client, RunForm());

        // Assert
        Assert.That(reply, Is.EqualTo("serverVersion=0.1.0\naction=none\n"));
    }

    [Test]
    public async Task Heartbeat_IsExemptFromTheCsrfHeaderAndDoesNotNeedACookie()
    {
        // Arrange：用 CreateClient（沒有防偽標頭）已經涵蓋；這裡再確認回應沒有設任何 Cookie。
        using var factory = CreateFactory();
        using var client = factory.CreateClient();

        // Act
        using var response = await client.SendAsync(Heartbeat(UpdaterToken, IdleForm));

        // Assert
        Assert.That(response.Headers.Contains("Set-Cookie"), Is.False);
    }

    [Test]
    public async Task Heartbeat_OtherMethods_AreNotAllowed()
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = factory.CreateClient();

        // Act
        using var response = await client.SendAsync(Bearer(HttpMethod.Get, HeartbeatRoute, UpdaterToken));

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.MethodNotAllowed));
    }

    [Test]
    public async Task Heartbeat_ClaimsToBeUtf8WithABom_StillParses()
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = factory.CreateClient();
        using var request = Heartbeat(UpdaterToken, IdleForm);
        request.Content = new ByteArrayContent([.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes(IdleForm)]);
        request.Content.Headers.TryAddWithoutValidation("Content-Type", "application/x-www-form-urlencoded");

        // Act
        using var response = await client.SendAsync(request);

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK));
    }

    [Test]
    public async Task Heartbeat_BodyIsNotValidUtf8_Is400AndNothingIsRecorded()
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, HeartbeatRoute)
        {
            Content = new ByteArrayContent([.. System.Text.Encoding.ASCII.GetBytes(IdleForm + "&note="), 0xC3, 0x28]),
        };
        request.Content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("application/x-www-form-urlencoded");
        request.Headers.TryAddWithoutValidation("Authorization", $"Bearer {UpdaterToken}");

        // Act
        using var response = await client.SendAsync(request);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest));
            Assert.That(factory.Services.GetRequiredService<UpgradeCoordinator>().Snapshot().LastSeenAt, Is.Null);
        }
    }
}
