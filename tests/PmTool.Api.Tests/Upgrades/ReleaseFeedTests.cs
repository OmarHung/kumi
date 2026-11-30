using System.Net;
using System.Text;
using PmTool.Api.Upgrades;

namespace PmTool.Api.Tests.Upgrades;

[TestFixture]
[Parallelizable(ParallelScope.All)]
public sealed class ReleaseFeedTests
{
    private static readonly UpdatesOptions Options = new(true, "example-org/example", new Uri("https://api.example.test/"), null);
    private static readonly ServerBuildInfo Build = new(new SemanticVersion(0, 1, 0), null, null, ServerBuildInfo.LocalBuild, false);

    private static ReleaseFeed FeedFor(FakeFeedHandler handler) => new(new SingleHandlerClientFactory(handler), Options, Build);

    private static async Task<FeedResult> FetchAsync(FakeFeedHandler handler) => await FeedFor(handler).FetchAsync(CancellationToken.None);

    [Test]
    public async Task Fetch_SendsOnlyTheDocumentedRequest()
    {
        // Arrange
        var handler = new FakeFeedHandler();

        // Act
        await FetchAsync(handler);

        // Assert
        var request = handler.LastRequest;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(request.Method, Is.EqualTo(HttpMethod.Get));
            Assert.That(request.RequestUri!.AbsoluteUri, Is.EqualTo("https://api.example.test/repos/example-org/example/releases?per_page=30"));
            Assert.That(request.Headers.GetValues("Accept"), Is.EqualTo(new[] { "application/vnd.github+json" }));
            Assert.That(request.Headers.GetValues("X-GitHub-Api-Version"), Is.EqualTo(new[] { "2022-11-28" }));
            Assert.That(request.Headers.UserAgent.ToString(), Is.EqualTo("Kumi/0.1.0"));
            Assert.That(request.Headers.Authorization, Is.Null, "不帶任何憑證");
            Assert.That(request.Content, Is.Null, "不帶任何資料");
        }
    }

    [Test]
    public async Task Fetch_BaseUrlWithoutTrailingSlashOrWithPath_StillBuildsTheRoute()
    {
        // Arrange
        var handler = new FakeFeedHandler();
        var options = Options with { ApiBaseUrl = new Uri("http://localhost:5055/fake") };

        // Act
        await new ReleaseFeed(new SingleHandlerClientFactory(handler), options, Build).FetchAsync(CancellationToken.None);

        // Assert
        Assert.That(handler.LastRequest.RequestUri!.AbsoluteUri, Is.EqualTo("http://localhost:5055/fake/repos/example-org/example/releases?per_page=30"));
    }

    [Test]
    public async Task Fetch_Releases_AreSortedNewestFirstWithTheDocumentedShape()
    {
        // Arrange
        var handler = new FakeFeedHandler
        {
            OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Json(FakeFeedHandler.Array(
                FakeFeedHandler.Release("v0.2.0", body: "## 變更\n- 新功能"),
                FakeFeedHandler.Release("v0.10.0"),
                FakeFeedHandler.Release("v0.9.5")))),
        };

        // Act
        var result = await FetchAsync(handler);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Error, Is.Null);
            Assert.That(result.Releases!.Select(release => release.Version), Is.EqualTo(new[] { "0.10.0", "0.9.5", "0.2.0" }));
            var second = result.Releases![2];
            Assert.That(second.Name, Is.EqualTo("Kumi 0.2.0"));
            Assert.That(second.Notes, Is.EqualTo("## 變更\n- 新功能"));
            Assert.That(second.PublishedAt, Is.EqualTo(new DateTimeOffset(2026, 11, 30, 3, 0, 0, TimeSpan.Zero)));
            Assert.That(second.Url, Is.EqualTo("https://github.com/example-org/example/releases/tag/v0.2.0"));
        }
    }

    [Test]
    public async Task Fetch_DraftsPrereleasesAndMalformedTags_AreSkipped()
    {
        // Arrange
        var handler = new FakeFeedHandler
        {
            OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Json(FakeFeedHandler.Array(
                FakeFeedHandler.Release("v0.9.0", draft: true),
                FakeFeedHandler.Release("v0.8.0", prerelease: true),
                FakeFeedHandler.Release("v0.7"),
                FakeFeedHandler.Release("v01.2.3"),
                FakeFeedHandler.Release("0.6.0"),
                FakeFeedHandler.Release("v0.5.0-rc1"),
                FakeFeedHandler.Release("nightly"),
                FakeFeedHandler.Release("v0.4.0", published: null),
                FakeFeedHandler.Release("v0.3.0")))),
        };

        // Act
        var result = await FetchAsync(handler);

        // Assert
        Assert.That(result.Releases!.Select(release => release.Version), Is.EqualTo(new[] { "0.3.0" }));
    }

    [Test]
    public async Task Fetch_ItemsThatAreNotObjectsOrLackTheFlags_AreSkippedWithoutFailingTheWholeFeed()
    {
        // Arrange
        var handler = new FakeFeedHandler
        {
            OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Json(
                """[1, "x", null, {"tag_name":"v0.2.0","published_at":"2026-11-30T03:00:00Z"}, {"tag_name":"v0.3.0","draft":false,"prerelease":false,"published_at":"2026-11-30T03:00:00Z"}]""")),
        };

        // Act
        var result = await FetchAsync(handler);

        // Assert：沒明說 draft 與 prerelease 是 false 的不收；缺名稱與說明用預設值。
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Releases!.Select(release => release.Version), Is.EqualTo(new[] { "0.3.0" }));
            Assert.That(result.Releases![0].Name, Is.EqualTo("Kumi 0.3.0"));
            Assert.That(result.Releases![0].Notes, Is.Empty);
            Assert.That(result.Releases![0].Url, Is.EqualTo("https://github.com/example-org/example/releases/tag/v0.3.0"));
        }
    }

    [Test]
    public async Task Fetch_SameVersionTwice_KeepsTheFirst()
    {
        // Arrange
        var handler = new FakeFeedHandler
        {
            OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Json(FakeFeedHandler.Array(
                FakeFeedHandler.Release("v0.2.0", body: "first"),
                FakeFeedHandler.Release("v0.2.0", body: "second")))),
        };

        // Act
        var result = await FetchAsync(handler);

        // Assert
        Assert.That(result.Releases!.Single().Notes, Is.EqualTo("first"));
    }

    [Test]
    public async Task Fetch_LongNotes_AreCutAtTwentyThousandCharacters()
    {
        // Arrange
        var handler = new FakeFeedHandler
        {
            OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Json(FakeFeedHandler.Array(FakeFeedHandler.Release("v0.2.0", body: new string('a', 25_000))))),
        };

        // Act
        var result = await FetchAsync(handler);

        // Assert
        Assert.That(result.Releases!.Single().Notes, Has.Length.EqualTo(UpgradeRules.MaxNotesLength));
    }

    [Test]
    public async Task Fetch_NotesCutInTheMiddleOfASurrogatePair_DropTheHalfCharacter()
    {
        // Arrange：第 20,000 個位置剛好是代理對的前半。
        var body = new string('a', UpgradeRules.MaxNotesLength - 1) + "😀" + "tail";
        var handler = new FakeFeedHandler
        {
            OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Json(FakeFeedHandler.Array(FakeFeedHandler.Release("v0.2.0", body: body)))),
        };

        // Act
        var notes = (await FetchAsync(handler)).Releases!.Single().Notes;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(notes, Has.Length.EqualTo(UpgradeRules.MaxNotesLength - 1));
            Assert.That(char.IsHighSurrogate(notes[^1]), Is.False);
        }
    }

    [TestCase("http://github.com/example-org/example/releases/tag/v0.2.0")]
    [TestCase("javascript:alert(1)")]
    [TestCase("not a url")]
    [TestCase("https://user:secret@example.com/example")]
    public async Task Fetch_LinkThatIsNotAPlainHttps_IsReplacedByTheReleasesPageOfTheRepository(string link)
    {
        // Arrange
        var handler = new FakeFeedHandler
        {
            OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Json(FakeFeedHandler.Array(FakeFeedHandler.Release("v0.2.0", htmlUrl: link)))),
        };

        // Act
        var result = await FetchAsync(handler);

        // Assert
        Assert.That(result.Releases!.Single().Url, Is.EqualTo("https://github.com/example-org/example/releases/tag/v0.2.0"));
    }

    [TestCase(HttpStatusCode.Forbidden, UpgradeRules.CheckErrorRateLimited)]
    [TestCase(HttpStatusCode.TooManyRequests, UpgradeRules.CheckErrorRateLimited)]
    [TestCase(HttpStatusCode.InternalServerError, UpgradeRules.CheckErrorUnreachable)]
    [TestCase(HttpStatusCode.NotFound, UpgradeRules.CheckErrorUnreachable)]
    [TestCase(HttpStatusCode.BadGateway, UpgradeRules.CheckErrorUnreachable)]
    public async Task Fetch_ErrorStatus_MapsToTheDocumentedError(HttpStatusCode status, string expected)
    {
        // Arrange
        var handler = new FakeFeedHandler { OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Status(status)) };

        // Act
        var result = await FetchAsync(handler);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Error, Is.EqualTo(expected));
            Assert.That(result.Releases, Is.Null);
        }
    }

    [Test]
    public async Task Fetch_ConnectionFailure_IsUnreachable()
    {
        // Arrange
        var handler = new FakeFeedHandler { OnSend = (_, _) => throw new HttpRequestException("connection refused") };

        // Act
        var result = await FetchAsync(handler);

        // Assert
        Assert.That(result.Error, Is.EqualTo(UpgradeRules.CheckErrorUnreachable));
    }

    [Test]
    public async Task Fetch_NoAnswerWithinTheTimeout_IsUnreachable()
    {
        // Arrange：handler 一直等到被取消；取消的是 10 秒的期限，不是呼叫端。
        var handler = new FakeFeedHandler
        {
            OnSend = async (_, token) =>
            {
                await Task.Delay(Timeout.Infinite, token);
                return FakeFeedHandler.Status(HttpStatusCode.OK);
            },
        };

        // Act
        var result = await FetchAsync(handler);

        // Assert
        Assert.That(result.Error, Is.EqualTo(UpgradeRules.CheckErrorUnreachable));
    }

    [Test]
    public void Fetch_CallerCancels_TheCancellationPropagatesInsteadOfBecomingAnError()
    {
        // Arrange
        var handler = new FakeFeedHandler
        {
            OnSend = async (_, token) =>
            {
                await Task.Delay(Timeout.Infinite, token);
                return FakeFeedHandler.Status(HttpStatusCode.OK);
            },
        };
        using var cancellation = new CancellationTokenSource(TimeSpan.FromMilliseconds(50));

        // Assert
        Assert.That(async () => await FeedFor(handler).FetchAsync(cancellation.Token), Throws.InstanceOf<OperationCanceledException>());
    }

    [TestCase("not json")]
    [TestCase("{}")]
    [TestCase("\"text\"")]
    [TestCase("")]
    [TestCase("[")]
    public async Task Fetch_ResponseThatIsNotAJsonArray_IsInvalid(string body)
    {
        // Arrange
        var handler = new FakeFeedHandler { OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Json(body)) };

        // Act
        var result = await FetchAsync(handler);

        // Assert
        Assert.That(result.Error, Is.EqualTo(UpgradeRules.CheckErrorInvalidResponse));
    }

    [Test]
    public async Task Fetch_DeclaredLengthOverTheLimit_IsInvalidWithoutReadingTheBody()
    {
        // Arrange
        var handler = new FakeFeedHandler
        {
            OnSend = (_, _) =>
            {
                var content = new ByteArrayContent([]);
                content.Headers.ContentLength = UpgradeRules.MaxFeedBytes + 1;
                return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = content });
            },
        };

        // Act
        var result = await FetchAsync(handler);

        // Assert
        Assert.That(result.Error, Is.EqualTo(UpgradeRules.CheckErrorInvalidResponse));
    }

    [Test]
    public async Task Fetch_StreamedBodyOverTheLimit_IsInvalid()
    {
        // Arrange：沒有 Content-Length（例如 chunked）也要擋，不能只看標頭。
        var handler = new FakeFeedHandler
        {
            OnSend = (_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StreamContent(new RepeatingStream(UpgradeRules.MaxFeedBytes + 10)),
            }),
        };

        // Act
        var result = await FetchAsync(handler);

        // Assert
        Assert.That(result.Error, Is.EqualTo(UpgradeRules.CheckErrorInvalidResponse));
    }

    [Test]
    public async Task Fetch_BodyExactlyAtTheLimit_IsStillParsed()
    {
        // Arrange：用空白把一個合法的清單補到剛好 2 MiB。
        var core = FakeFeedHandler.Array(FakeFeedHandler.Release("v0.2.0"));
        var padded = core + new string(' ', UpgradeRules.MaxFeedBytes - Encoding.UTF8.GetByteCount(core));
        var handler = new FakeFeedHandler { OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Json(padded)) };

        // Act
        var result = await FetchAsync(handler);

        // Assert
        Assert.That(result.Releases!.Single().Version, Is.EqualTo("0.2.0"));
    }

    /// <summary>不會結束的資料流，最多給 <c>length</c> 個位元組：確認讀取在超過上限時就停，不是讀到完。</summary>
    private sealed class RepeatingStream(int length) : Stream
    {
        private int _position;

        public override bool CanRead => true;

        public override bool CanSeek => false;

        public override bool CanWrite => false;

        public override long Length => length;

        public override long Position
        {
            get => _position;
            set => throw new NotSupportedException();
        }

        public override int Read(byte[] buffer, int offset, int count)
        {
            var take = Math.Min(count, length - _position);
            Array.Fill(buffer, (byte)' ', offset, take);
            _position += take;
            return take;
        }

        public override void Flush()
        {
        }

        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

        public override void SetLength(long value) => throw new NotSupportedException();

        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    [TestCase("https://example.com/example-org/example/releases/tag/v0.2.0")]
    [TestCase("https://github.com.evil.test/example-org/example/releases/tag/v0.2.0")]
    [TestCase("https://github.com/other-org/other/releases/tag/v0.2.0")]
    [TestCase("https://github.com/example-org/example-evil/releases/tag/v0.2.0")]
    [TestCase("https://github.com:8443/example-org/example/releases/tag/v0.2.0")]
    public async Task Fetch_HttpsLinkOnAnotherHostOrRepository_IsReplacedByTheRepositoryTagPage(string link)
    {
        // Arrange
        var handler = new FakeFeedHandler
        {
            OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Json(FakeFeedHandler.Array(FakeFeedHandler.Release("v0.2.0", htmlUrl: link)))),
        };

        // Act
        var result = await FetchAsync(handler);

        // Assert
        Assert.That(result.Releases!.Single().Url, Is.EqualTo("https://github.com/example-org/example/releases/tag/v0.2.0"));
    }

    [Test]
    public async Task Fetch_GitHubLinkOfTheRepositoryInAnyCase_IsKept()
    {
        // Arrange
        var handler = new FakeFeedHandler
        {
            OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Json(FakeFeedHandler.Array(
                FakeFeedHandler.Release("v0.2.0", htmlUrl: "https://GitHub.com/Example-Org/EXAMPLE/releases/tag/v0.2.0")))),
        };

        // Act
        var result = await FetchAsync(handler);

        // Assert
        Assert.That(result.Releases!.Single().Url, Is.EqualTo("https://github.com/Example-Org/EXAMPLE/releases/tag/v0.2.0"));
    }

    [Test]
    public async Task Fetch_PublishedAtWithoutAnOffset_IsReadAsUtc()
    {
        // Arrange
        var handler = new FakeFeedHandler
        {
            OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Json(FakeFeedHandler.Array(
                FakeFeedHandler.Release("v0.2.0", published: "2026-11-30T03:00:00")))),
        };

        // Act
        var result = await FetchAsync(handler);

        // Assert
        Assert.That(result.Releases!.Single().PublishedAt, Is.EqualTo(new DateTimeOffset(2026, 11, 30, 3, 0, 0, TimeSpan.Zero)));
    }

    [Test]
    public async Task Fetch_NameAndNotes_LoseControlCharactersAndNormalizeLineEndings()
    {
        // Arrange
        var release = FakeFeedHandler.Release("v0.2.0", body: "a\u0000b\r\nc\u0001d\te\rf\u001Fg\nh");
        release["name"] = "Ku\u0000mi\u0007 0.2.0\r\nx";
        var handler = new FakeFeedHandler { OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Json(FakeFeedHandler.Array(release))) };

        // Act
        var result = await FetchAsync(handler);

        // Assert
        var parsed = result.Releases!.Single();
        using (Assert.EnterMultipleScope())
        {
            Assert.That(parsed.Notes, Is.EqualTo("ab\ncd\tefg\nh"));
            Assert.That(parsed.Name, Is.EqualTo("Kumi 0.2.0\nx"));
        }
    }

    [Test]
    public async Task Fetch_NameOnlyControlCharacters_FallsBackToTheDefaultName()
    {
        // Arrange
        var release = FakeFeedHandler.Release("v0.2.0");
        release["name"] = "\u0000\u0001";
        var handler = new FakeFeedHandler { OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Json(FakeFeedHandler.Array(release))) };

        // Act
        var result = await FetchAsync(handler);

        // Assert
        Assert.That(result.Releases!.Single().Name, Is.EqualTo("Kumi 0.2.0"));
    }
}
