using System.Net;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using PmTool.Api.Tests.Support;
using PmTool.Api.Upgrades;
using PmTool.Identity;
using static PmTool.Api.Tests.AccessTokenAuthenticationTests;
using static PmTool.Api.Tests.Upgrades.UpgradeTestApi;

namespace PmTool.Api.Tests.Upgrades;

/// <summary>版本頁、手動檢查、升級與取消（擁有者、只能用 Cookie）。</summary>
[TestFixture]
[Parallelizable(ParallelScope.All)]
public sealed class SystemVersionEndpointTests
{
    private static async Task<HttpClient> OwnerAsync(ApiFactory factory) =>
        await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);

    private static async Task<JsonNode> DataAsync(HttpResponseMessage response, HttpStatusCode status = HttpStatusCode.OK) =>
        (await ApiRequests.AssertSuccessEnvelopeAsync(response, status))!;

    [Test]
    public async Task Get_Owner_ReturnsTheContractShape()
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = await OwnerAsync(factory);

        // Act
        using var response = await client.GetAsync(VersionRoute);
        var data = await DataAsync(response);

        // Assert
        var expected = JsonNode.Parse("""
            {
              "current": { "version": "0.1.0", "commit": null, "sourceDate": null, "build": "local", "dirty": false },
              "releases": {
                "checkEnabled": false, "checkedAt": null, "checkError": null,
                "releasesUrl": "https://github.com/OmarHung/kumi/releases", "latest": null, "newer": []
              },
              "updater": {
                "configured": true, "online": false, "lastSeenAt": null, "installState": null,
                "installedVersion": null, "pending": null, "run": null
              }
            }
            """)!;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(JsonNode.DeepEquals(data.AsObject()["updater"], expected["updater"]), Is.True, data.ToJsonString());
            Assert.That(JsonNode.DeepEquals(data.AsObject()["releases"], expected["releases"]), Is.True, data.ToJsonString());
            Assert.That(data["current"]!["version"]!.GetValue<string>(), Is.EqualTo("0.1.0"));
            Assert.That(data["current"]!["build"]!.GetValue<string>(), Is.EqualTo("local"));
            Assert.That(data["current"]!["dirty"]!.GetValue<bool>(), Is.False);
            Assert.That(data["current"]!["updatedAt"], Is.Null);
            Assert.That(response.Headers.CacheControl?.NoStore, Is.True);
        }
    }

    [Test]
    public async Task Get_DeployedAtSet_ReturnsItAsTheUpdateTimeInUtc()
    {
        // Arrange：deploy-local.sh 部署時把當下的時間交給 api（Updates:DeployedAt）
        using var factory = CreateFactory(deployedAt: "2026-11-30T15:40:00+08:00");
        using var client = await OwnerAsync(factory);

        // Act
        using var response = await client.GetAsync(VersionRoute);
        var current = (await DataAsync(response))["current"]!;

        // Assert
        Assert.That(current["updatedAt"]!.GetValue<DateTimeOffset>(), Is.EqualTo(new DateTimeOffset(2026, 11, 30, 7, 40, 0, TimeSpan.Zero)));
    }

    [Test]
    public async Task Get_NoUpdaterToken_ShowsNotConfiguredWithNullDetails()
    {
        // Arrange
        using var factory = CreateFactory(withToken: false);
        using var client = await OwnerAsync(factory);

        // Act
        using var response = await client.GetAsync(VersionRoute);
        var updater = (await DataAsync(response))["updater"]!;

        // Assert
        var expected = JsonNode.Parse("""
            { "configured": false, "online": false, "lastSeenAt": null, "installState": null, "installedVersion": null, "pending": null, "run": null }
            """);
        Assert.That(JsonNode.DeepEquals(updater, expected), Is.True, updater.ToJsonString());
    }

    [Test]
    public async Task Get_AfterAHeartbeatWithARun_ShowsTheUpdaterAndTheRun()
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = await OwnerAsync(factory);
        using var updater = factory.CreateClient();
        await BeatAsync(updater, "protocol=1&installState=ready&installedVersion=0.1.0"
            + "&runId=0190a000-0000-7000-8000-0000000000c1&runFrom=0.1.0&runTo=0.2.0&runState=failed&runStep=deploy"
            + "&runError=deploy_failed&runStartedAt=1795000000&runFinishedAt=1795000060&runBackup=pre-upgrade-1.dump");

        // Act
        using var response = await client.GetAsync(VersionRoute);
        var shown = (await DataAsync(response))["updater"]!;

        // Assert
        var expectedRun = JsonNode.Parse("""
            {
              "runId": "0190a000-0000-7000-8000-0000000000c1", "fromVersion": "0.1.0", "toVersion": "0.2.0",
              "state": "failed", "step": "deploy", "error": "deploy_failed",
              "startedAt": "2026-11-18T11:06:40Z", "finishedAt": "2026-11-18T11:07:40Z", "backupFile": "pre-upgrade-1.dump"
            }
            """);
        using (Assert.EnterMultipleScope())
        {
            Assert.That(shown["online"]!.GetValue<bool>(), Is.True);
            Assert.That(shown["installState"]!.GetValue<string>(), Is.EqualTo("ready"));
            Assert.That(shown["installedVersion"]!.GetValue<string>(), Is.EqualTo("0.1.0"));
            Assert.That(shown["lastSeenAt"]!.GetValue<DateTimeOffset>(), Is.EqualTo(factory.Modules.Time.GetUtcNow()));
            Assert.That(JsonNode.DeepEquals(shown["run"], expectedRun), Is.True, shown["run"]!.ToJsonString());
        }
    }

    [Test]
    public async Task Get_AfterTheCheckFoundNewVersions_ListsThemNewestFirstWithTheLatest()
    {
        // Arrange
        using var factory = CreateFactory(feed: FeedWith("v0.1.0", "v0.2.0", "v0.3.0"));
        using var client = await OwnerAsync(factory);
        (await client.PostAsync("/v1/system/version/check", null)).Dispose();

        // Act
        using var response = await client.GetAsync(VersionRoute);
        var releases = (await DataAsync(response))["releases"]!;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(releases["checkEnabled"]!.GetValue<bool>(), Is.True);
            Assert.That(releases["checkError"], Is.Null);
            Assert.That(releases["latest"]!["version"]!.GetValue<string>(), Is.EqualTo("0.3.0"));
            Assert.That(releases["newer"]!.AsArray().Select(item => item!["version"]!.GetValue<string>()), Is.EqualTo(new[] { "0.3.0", "0.2.0" }));
            Assert.That(releases["newer"]![0]!.AsObject().Select(pair => pair.Key), Is.EquivalentTo(new[] { "version", "name", "notes", "publishedAt", "url" }));
        }
    }

    [Test]
    public async Task Get_MoreThanTenNewerVersions_ListsOnlyTheTenNewest()
    {
        // Arrange
        using var factory = CreateFactory(feed: FeedWith([.. Enumerable.Range(1, 14).Select(minor => $"v0.{minor + 1}.0")]));
        using var client = await OwnerAsync(factory);

        // Act
        using var response = await client.PostAsync("/v1/system/version/check", null);
        var newer = (await DataAsync(response))["releases"]!["newer"]!.AsArray();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(newer, Has.Count.EqualTo(10));
            Assert.That(newer[0]!["version"]!.GetValue<string>(), Is.EqualTo("0.15.0"));
            Assert.That(newer[9]!["version"]!.GetValue<string>(), Is.EqualTo("0.6.0"));
        }
    }

    [Test]
    public async Task Get_NotTheOwner_Is403WithTheOwnerOnlyCode()
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Member);

        // Act
        using var response = await client.GetAsync(VersionRoute);

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.Forbidden, ApiErrorCodes.SystemOwnerOnly);
    }

    [TestCase(OrganizationRole.Admin)]
    [TestCase(OrganizationRole.Member)]
    [TestCase(OrganizationRole.Guest)]
    public async Task EveryEndpoint_OwnerDemotedAfterSigningIn_IsRefusedBecauseTheRoleIsCheckedEveryTime(OrganizationRole role)
    {
        // Arrange：登入時是擁有者，之後身分模組裡的角色變了；工作階段裡的舊角色不算數。
        using var factory = CreateFactory(feed: FeedWith("v0.2.0"));
        using var client = await OwnerAsync(factory);
        factory.Modules.People.Add(TestUsers.OrganizationId, TestUsers.ToPerson(TestUsers.Owner) with { Role = role });
        (HttpMethod Method, string Route, object? Body)[] requests =
        [
            (HttpMethod.Get, VersionRoute, null),
            (HttpMethod.Post, VersionRoute + "/check", null),
            (HttpMethod.Post, UpgradeRoute, new { version = "0.2.0" }),
            (HttpMethod.Delete, UpgradeRoute, null),
        ];

        foreach (var (method, route, body) in requests)
        {
            // Act
            using var request = new HttpRequestMessage(method, route);
            if (body is not null)
            {
                request.Content = ApiRequests.Json(body);
            }

            using var response = await client.SendAsync(request);

            // Assert
            await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.Forbidden, ApiErrorCodes.SystemOwnerOnly);
        }
    }

    [Test]
    public async Task EveryEndpoint_DisabledOwner_IsRefused()
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = await OwnerAsync(factory);
        factory.Modules.People.Add(TestUsers.OrganizationId, TestUsers.ToPerson(TestUsers.Owner) with { IsDisabled = true });

        // Act
        using var response = await client.GetAsync(VersionRoute);

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.Forbidden, ApiErrorCodes.SystemOwnerOnly);
    }

    [Test]
    public async Task EveryEndpoint_NotSignedIn_Is401()
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = factory.CreateApiClient();

        // Act
        var responses = new[]
        {
            await client.GetAsync(VersionRoute),
            await client.PostAsync(VersionRoute + "/check", null),
            await client.PostAsync(UpgradeRoute, ApiRequests.Json(new { version = "0.2.0" })),
            await client.DeleteAsync(UpgradeRoute),
        };

        // Assert
        Assert.That(responses.Select(response => response.StatusCode), Is.All.EqualTo(HttpStatusCode.Unauthorized));
    }

    [TestCase("GET", VersionRoute)]
    [TestCase("POST", VersionRoute + "/check")]
    [TestCase("POST", UpgradeRoute)]
    [TestCase("DELETE", UpgradeRoute)]
    public async Task EveryEndpoint_PersonalAccessToken_IsRefusedForAnyScope(string method, string route)
    {
        // Arrange：擁有者自己的權杖、所有範圍都有，也不能用：版本與升級只能在網頁上做。
        using var factory = CreateFactory();
        var secret = factory.Modules.AccessTokens.Issue(
            TestUsers.Owner, AccessTokenScope.ItemsRead, AccessTokenScope.ItemsWrite, AccessTokenScope.BlueprintRead, AccessTokenScope.BlueprintWrite);
        using var client = factory.CreateClient();

        // Act
        using var response = await client.SendAsync(Bearer(new HttpMethod(method), route, secret));

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.Forbidden, ApiErrorCodes.InsufficientScope);
    }

    [Test]
    public async Task EveryEndpoint_UpdaterCredential_IsAnonymousAnd401()
    {
        // Arrange：更新程式的憑證只能打心跳，帶去打別的端點就是匿名。
        using var factory = CreateFactory();
        using var client = factory.CreateClient();

        // Act
        using var response = await client.SendAsync(Bearer(HttpMethod.Get, VersionRoute, UpdaterToken));

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.Unauthorized, ApiErrorCodes.AuthRequired);
    }

    [Test]
    public async Task Check_Owner_AsksGitHubOnceAndReturnsTheSameShapeAsGet()
    {
        // Arrange
        var feed = FeedWith("v0.2.0");
        using var factory = CreateFactory(feed: feed);
        using var client = await OwnerAsync(factory);

        // Act
        using var response = await client.PostAsync("/v1/system/version/check", null);
        var data = await DataAsync(response);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(feed.CallCount, Is.EqualTo(1));
            Assert.That(data["releases"]!["checkedAt"]!.GetValue<DateTimeOffset>(), Is.EqualTo(factory.Modules.Time.GetUtcNow()));
            Assert.That(data["releases"]!["newer"]!.AsArray(), Has.Count.EqualTo(1));
            Assert.That(data.AsObject().Select(pair => pair.Key), Is.EquivalentTo(new[] { "current", "releases", "updater" }));
        }
    }

    [Test]
    public async Task Check_AgainWithinSixtySeconds_DoesNotAskGitHubAgain_ButAfterwardsItDoes()
    {
        // Arrange
        var feed = FeedWith("v0.2.0");
        using var factory = CreateFactory(feed: feed);
        using var client = await OwnerAsync(factory);
        (await client.PostAsync("/v1/system/version/check", null)).Dispose();

        // Act
        factory.Modules.Time.Advance(TimeSpan.FromSeconds(30));
        using var tooSoon = await client.PostAsync("/v1/system/version/check", null);
        factory.Modules.Time.Advance(TimeSpan.FromSeconds(30));
        using var later = await client.PostAsync("/v1/system/version/check", null);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(tooSoon.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That(later.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That(feed.CallCount, Is.EqualTo(2));
        }
    }

    [Test]
    public async Task Check_CheckDisabled_Returns200WithoutCallingGitHub()
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = await OwnerAsync(factory);

        // Act
        using var response = await client.PostAsync("/v1/system/version/check", null);
        var releases = (await DataAsync(response))["releases"]!;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(releases["checkEnabled"]!.GetValue<bool>(), Is.False);
            Assert.That(releases["checkedAt"], Is.Null);
        }
    }

    [TestCase(HttpStatusCode.Forbidden, "rate_limited")]
    [TestCase(HttpStatusCode.TooManyRequests, "rate_limited")]
    [TestCase(HttpStatusCode.BadGateway, "unreachable")]
    public async Task Check_GitHubFails_Is200WithTheCheckError(HttpStatusCode status, string expected)
    {
        // Arrange
        var feed = new FakeFeedHandler { OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Status(status)) };
        using var factory = CreateFactory(feed: feed);
        using var client = await OwnerAsync(factory);

        // Act
        using var response = await client.PostAsync("/v1/system/version/check", null);
        var releases = (await DataAsync(response))["releases"]!;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(releases["checkError"]!.GetValue<string>(), Is.EqualTo(expected));
            Assert.That(releases["checkedAt"], Is.Not.Null);
            Assert.That(releases["newer"]!.AsArray(), Is.Empty);
        }
    }

    [Test]
    public async Task Upgrade_ReadyUpdaterAndKnownRelease_Is202AndTheNextHeartbeatGetsTheAction()
    {
        // Arrange
        using var factory = CreateFactory(feed: FeedWith("v0.2.0"));
        using var client = await OwnerAsync(factory);
        using var updater = factory.CreateClient();
        await BeatAsync(updater);
        (await client.PostAsync("/v1/system/version/check", null)).Dispose();

        // Act
        using var response = await client.PostAsync(UpgradeRoute, ApiRequests.Json(new { version = "0.2.0" }));
        var accepted = await DataAsync(response, HttpStatusCode.Accepted);
        var requestId = accepted["requestId"]!.GetValue<Guid>();
        var heartbeat = await BeatAsync(updater);
        using var version = await client.GetAsync(VersionRoute);
        var pending = (await DataAsync(version))["updater"]!["pending"]!;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(accepted.AsObject().Select(pair => pair.Key), Is.EqualTo(new[] { "requestId" }));
            Assert.That(heartbeat, Is.EqualTo($"serverVersion=0.1.0\naction=upgrade\nrequest={requestId}\nversion=0.2.0\n"));
            Assert.That(pending["requestId"]!.GetValue<Guid>(), Is.EqualTo(requestId));
            Assert.That(pending["version"]!.GetValue<string>(), Is.EqualTo("0.2.0"));
            Assert.That(pending["requestedBy"]!["id"]!.GetValue<Guid>(), Is.EqualTo(TestUsers.Owner.PersonId));
            Assert.That(pending["requestedBy"]!["name"]!.GetValue<string>(), Is.EqualTo(TestUsers.Owner.DisplayName));
            Assert.That(pending["requestedAt"], Is.Not.Null);
        }
    }

    [Test]
    public async Task Upgrade_Accepted_LogsAWarningWithThePersonAndBothVersions()
    {
        // Arrange
        var logs = new CapturingLoggerProvider();
        using var factory = CreateFactory(feed: FeedWith("v0.2.0"), logs: logs);
        using var client = await OwnerAsync(factory);
        using var updater = factory.CreateClient();
        await BeatAsync(updater);
        (await client.PostAsync("/v1/system/version/check", null)).Dispose();

        // Act
        (await client.PostAsync(UpgradeRoute, ApiRequests.Json(new { version = "0.2.0" }))).Dispose();

        // Assert
        var entry = logs.Entries.Single(log => log.Category == "PmTool.Api.Upgrades" && log.Message.Contains("升級到"));
        using (Assert.EnterMultipleScope())
        {
            Assert.That(entry.Level, Is.EqualTo(Microsoft.Extensions.Logging.LogLevel.Warning));
            Assert.That(entry.Properties["PersonId"], Is.EqualTo(TestUsers.Owner.PersonId));
            Assert.That(entry.Properties["FromVersion"], Is.EqualTo("0.1.0"));
            Assert.That(entry.Properties["ToVersion"], Is.EqualTo("0.2.0"));
        }
    }

    [TestCase("")]
    [TestCase("abc")]
    [TestCase("0.2")]
    [TestCase("v0.2.0")]
    [TestCase("00.2.0")]
    [TestCase("0.2.0-rc1")]
    [TestCase("0.2.0 ")]
    public async Task Upgrade_VersionNotInMajorMinorPatchForm_Is422(string version)
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = await OwnerAsync(factory);

        // Act
        using var response = await client.PostAsync(UpgradeRoute, ApiRequests.Json(new { version }));

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.UnprocessableEntity, ApiErrorCodes.SystemVersionInvalid);
    }

    [Test]
    public async Task Upgrade_BodyWithoutVersionOrWithOtherFields_IsABadRequest()
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = await OwnerAsync(factory);

        // Act
        using var missing = await client.PostAsync(UpgradeRoute, ApiRequests.Json(new { }));
        using var extra = await client.PostAsync(UpgradeRoute, ApiRequests.Json(new { version = "0.2.0", force = true }));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(missing.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest));
            Assert.That(extra.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest));
        }
    }

    [Test]
    public async Task Upgrade_NoUpdaterToken_Is409NotConfigured()
    {
        // Arrange
        using var factory = CreateFactory(withToken: false, feed: FeedWith("v0.2.0"));
        using var client = await OwnerAsync(factory);

        // Act
        using var response = await client.PostAsync(UpgradeRoute, ApiRequests.Json(new { version = "0.2.0" }));

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.Conflict, ApiErrorCodes.SystemUpdaterNotConfigured);
    }

    [Test]
    public async Task Upgrade_UpdaterNeverSeen_Is409Offline()
    {
        // Arrange
        using var factory = CreateFactory(feed: FeedWith("v0.2.0"));
        using var client = await OwnerAsync(factory);
        (await client.PostAsync("/v1/system/version/check", null)).Dispose();

        // Act
        using var response = await client.PostAsync(UpgradeRoute, ApiRequests.Json(new { version = "0.2.0" }));

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.Conflict, ApiErrorCodes.SystemUpdaterOffline);
    }

    [Test]
    public async Task Upgrade_InstallNotReady_Is409()
    {
        // Arrange
        using var factory = CreateFactory(feed: FeedWith("v0.2.0"));
        using var client = await OwnerAsync(factory);
        using var updater = factory.CreateClient();
        await BeatAsync(updater, "protocol=1&installState=dirty&installedVersion=0.1.0");
        (await client.PostAsync("/v1/system/version/check", null)).Dispose();

        // Act
        using var response = await client.PostAsync(UpgradeRoute, ApiRequests.Json(new { version = "0.2.0" }));

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.Conflict, ApiErrorCodes.SystemInstallNotReady);
    }

    [TestCase("0.9.0")]
    [TestCase("0.1.0")]
    public async Task Upgrade_VersionNotAmongTheNewerReleases_Is409ReleaseUnknown(string version)
    {
        // Arrange
        using var factory = CreateFactory(feed: FeedWith("v0.1.0", "v0.2.0"));
        using var client = await OwnerAsync(factory);
        using var updater = factory.CreateClient();
        await BeatAsync(updater);
        (await client.PostAsync("/v1/system/version/check", null)).Dispose();

        // Act
        using var response = await client.PostAsync(UpgradeRoute, ApiRequests.Json(new { version }));

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.Conflict, ApiErrorCodes.SystemReleaseUnknown);
    }

    [Test]
    public async Task Upgrade_CheckDisabledOrNeverRun_Is409ReleaseUnknown()
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = await OwnerAsync(factory);
        using var updater = factory.CreateClient();
        await BeatAsync(updater);

        // Act
        using var response = await client.PostAsync(UpgradeRoute, ApiRequests.Json(new { version = "0.2.0" }));

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.Conflict, ApiErrorCodes.SystemReleaseUnknown);
    }

    [Test]
    public async Task Upgrade_SecondRequestWhileOneIsPending_Is409InProgress()
    {
        // Arrange
        using var factory = CreateFactory(feed: FeedWith("v0.2.0"));
        using var client = await OwnerAsync(factory);
        using var updater = factory.CreateClient();
        await BeatAsync(updater);
        (await client.PostAsync("/v1/system/version/check", null)).Dispose();
        (await client.PostAsync(UpgradeRoute, ApiRequests.Json(new { version = "0.2.0" }))).Dispose();

        // Act
        using var response = await client.PostAsync(UpgradeRoute, ApiRequests.Json(new { version = "0.2.0" }));

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.Conflict, ApiErrorCodes.SystemUpgradeInProgress);
    }

    [Test]
    public async Task Upgrade_WhileARunIsRunning_Is409InProgress()
    {
        // Arrange
        using var factory = CreateFactory(feed: FeedWith("v0.2.0"));
        using var client = await OwnerAsync(factory);
        using var updater = factory.CreateClient();
        await BeatAsync(updater, IdleForm + "&runId=0190a000-0000-7000-8000-0000000000c1&runFrom=0.1.0&runTo=0.2.0&runState=running&runStartedAt=1795000000");
        (await client.PostAsync("/v1/system/version/check", null)).Dispose();

        // Act
        using var response = await client.PostAsync(UpgradeRoute, ApiRequests.Json(new { version = "0.2.0" }));

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.Conflict, ApiErrorCodes.SystemUpgradeInProgress);
    }

    [Test]
    public async Task Cancel_NothingPending_Is204()
    {
        // Arrange
        using var factory = CreateFactory();
        using var client = await OwnerAsync(factory);

        // Act
        using var response = await client.DeleteAsync(UpgradeRoute);

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.NoContent));
    }

    [Test]
    public async Task Cancel_PendingRequest_Is204AndTheUpdaterNeverGetsIt()
    {
        // Arrange
        using var factory = CreateFactory(feed: FeedWith("v0.2.0"));
        using var client = await OwnerAsync(factory);
        using var updater = factory.CreateClient();
        await BeatAsync(updater);
        (await client.PostAsync("/v1/system/version/check", null)).Dispose();
        (await client.PostAsync(UpgradeRoute, ApiRequests.Json(new { version = "0.2.0" }))).Dispose();

        // Act
        using var response = await client.DeleteAsync(UpgradeRoute);
        var heartbeat = await BeatAsync(updater);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.NoContent));
            Assert.That(heartbeat, Is.EqualTo("serverVersion=0.1.0\naction=none\n"));
        }
    }

    [Test]
    public async Task Cancel_AfterTheUpdaterTookIt_Is409AlreadyStarted()
    {
        // Arrange
        using var factory = CreateFactory(feed: FeedWith("v0.2.0"));
        using var client = await OwnerAsync(factory);
        using var updater = factory.CreateClient();
        await BeatAsync(updater);
        (await client.PostAsync("/v1/system/version/check", null)).Dispose();
        using var accepted = await client.PostAsync(UpgradeRoute, ApiRequests.Json(new { version = "0.2.0" }));
        var requestId = (await DataAsync(accepted, HttpStatusCode.Accepted))["requestId"]!.GetValue<Guid>();
        await BeatAsync(updater, IdleForm + $"&runId={requestId}&runFrom=0.1.0&runTo=0.2.0&runState=running&runStep=backup&runStartedAt=1795000000");

        // Act
        using var response = await client.DeleteAsync(UpgradeRoute);

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.Conflict, ApiErrorCodes.SystemUpgradeAlreadyStarted);
    }

    [Test]
    public async Task Upgrade_MoreThanTenNewerReleases_ShowsTenButTheOldestStillCanBeRequested()
    {
        // Arrange：落後 11 版，min_from 可能要求先升到中間的舊版本。
        var tags = Enumerable.Range(2, 11).Select(minor => $"v0.{minor}.0").ToArray();
        using var factory = CreateFactory(feed: FeedWith(tags));
        using var client = await OwnerAsync(factory);
        using var updater = factory.CreateClient();
        await BeatAsync(updater);
        using var checkResponse = await client.PostAsync("/v1/system/version/check", null);
        var shown = (await DataAsync(checkResponse))["releases"]!["newer"]!.AsArray();

        // Act
        using var response = await client.PostAsync(UpgradeRoute, ApiRequests.Json(new { version = "0.2.0" }));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(shown, Has.Count.EqualTo(UpgradeRules.MaxNewerReleases));
            Assert.That(shown[0]!["version"]!.GetValue<string>(), Is.EqualTo("0.12.0"));
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.Accepted));
        }
    }
}
