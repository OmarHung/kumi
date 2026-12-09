using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Kumi.Abstractions;

namespace Kumi.Identity.Tests;

/// <summary>介面語系的設定：個人偏好、組織的預設值，以及它們怎麼出現在工作階段查出來的使用者上。</summary>
[TestFixture]
public sealed class LocaleSettingsTests
{
    private IdentityTestHost _host = null!;
    private AuthenticatedUser _owner = null!;

    private ILocaleSettings Settings => _host.Services.GetRequiredService<ILocaleSettings>();

    [SetUp]
    public async Task StartAsync()
    {
        _host = await IdentityTestHost.StartAsync();
        _owner = await _host.StartWithOwnerAsync();
    }

    [TearDown]
    public async Task StopAsync() => await _host.DisposeAsync();

    [Test]
    public async Task NewUser_HasNoPreferenceAndTheSourceOrganizationLocale()
    {
        Assert.That(_owner.LocalePreference, Is.Null);
        Assert.That(_owner.OrganizationLocale, Is.EqualTo(Locales.Source));
        Assert.That((await Settings.GetOrganizationAsync(_owner.ToActor(), CancellationToken.None)).Value.DefaultLocale, Is.EqualTo("zh-Hant"));
    }

    [Test]
    public async Task SetPersonPreference_ShowsUpOnTheNextSessionLookup_DespiteTheCache()
    {
        // Arrange
        var started = await _host.StartSessionAsync(_owner);
        Assert.That((await _host.FindAsync(started))!.User.LocalePreference, Is.Null);

        // Act
        var result = await Settings.SetPersonPreferenceAsync(_owner.ToActor(), "ja", CancellationToken.None);

        // Assert
        Assert.That(result.Succeeded, Is.True, result.Failure?.Message);
        Assert.That((await _host.FindAsync(started))!.User.LocalePreference, Is.EqualTo("ja"));
    }

    [Test]
    public async Task SetPersonPreference_WithNull_ClearsIt()
    {
        // Arrange
        await Settings.SetPersonPreferenceAsync(_owner.ToActor(), "ko", CancellationToken.None);
        var started = await _host.StartSessionAsync(_owner);

        // Act
        var result = await Settings.SetPersonPreferenceAsync(_owner.ToActor(), null, CancellationToken.None);

        // Assert
        Assert.That(result.Succeeded, Is.True);
        Assert.That((await _host.FindAsync(started))!.User.LocalePreference, Is.Null);
    }

    [TestCase("en-GB")]
    [TestCase("EN")]
    [TestCase("pseudo")]
    [TestCase("")]
    [TestCase("en\0")]
    [TestCase("zh-Hant\n")]
    [TestCase("xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx")]
    public async Task SetPersonPreference_WithAnUnsupportedValue_IsRejectedAndNothingChanges(string locale)
    {
        // Act
        var result = await Settings.SetPersonPreferenceAsync(_owner.ToActor(), locale, CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Failure?.Code, Is.EqualTo(IdentityErrorCodes.LocaleUnsupported));
            Assert.That(result.Failure?.Kind, Is.EqualTo(FailureKind.Invalid));
            Assert.That(result.Failure?.Details.Single().Path, Is.EqualTo("locale"));
        }

        var started = await _host.StartSessionAsync(_owner);
        Assert.That((await _host.FindAsync(started))!.User.LocalePreference, Is.Null);
    }

    [Test]
    public async Task SetOrganizationDefaultLocale_ByAdmin_ChangesItAndTheUsersSeeIt()
    {
        // Arrange
        var admin = await _host.AddUserAsync(_owner.ToActor(), OrganizationRole.Admin);
        var member = await _host.AddUserAsync(_owner.ToActor());
        var memberSession = await _host.StartSessionAsync(member);
        await _host.FindAsync(memberSession);

        // Act
        var result = await Settings.SetOrganizationDefaultLocaleAsync(admin.ToActor(), "fr", CancellationToken.None);

        // Assert
        Assert.That(result.Succeeded, Is.True, result.Failure?.Message);
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Value.DefaultLocale, Is.EqualTo("fr"));
            Assert.That(result.Value.Name, Is.EqualTo(_owner.OrganizationName));
            Assert.That(result.Value.OrganizationId, Is.EqualTo(_owner.OrganizationId));
            Assert.That(result.Value.TimeZone, Is.EqualTo(OrganizationTime.DefaultTimeZoneId));
        }

        var read = await Settings.GetOrganizationAsync(member.ToActor(), CancellationToken.None);
        Assert.That(read.Value, Is.EqualTo(result.Value));
        var fresh = await _host.Authentication.SignInAsync(member.Email, TestData.Password, CancellationToken.None);
        Assert.That(fresh!.OrganizationLocale, Is.EqualTo("fr"));
    }

    [Test]
    public async Task SetOrganizationDefaultLocale_ByMember_IsForbidden()
    {
        // Arrange
        var member = await _host.AddUserAsync(_owner.ToActor());

        // Act
        var result = await Settings.SetOrganizationDefaultLocaleAsync(member.ToActor(), "en", CancellationToken.None);

        // Assert
        Assert.That(result.Failure?.Code, Is.EqualTo(IdentityErrorCodes.Forbidden));
        Assert.That((await Settings.GetOrganizationAsync(member.ToActor(), CancellationToken.None)).Value.DefaultLocale, Is.EqualTo("zh-Hant"));
    }

    [Test]
    public async Task SetOrganizationDefaultLocale_ByAnActorWhoOnlyClaimsToBeAdmin_IsForbidden()
    {
        // Arrange：Actor 是呼叫者自己帶來的，模組要再查資料庫確認真的是管理員。
        var member = await _host.AddUserAsync(_owner.ToActor());

        // Act
        var result = await Settings.SetOrganizationDefaultLocaleAsync(member.ToActor() with { IsOrganizationAdmin = true }, "en", CancellationToken.None);

        // Assert
        Assert.That(result.Failure?.Code, Is.EqualTo(IdentityErrorCodes.Forbidden));
    }

    [Test]
    public async Task SetOrganizationDefaultLocale_WithAnUnsupportedValue_IsRejectedWithPathDefaultLocale()
    {
        // Act
        var result = await Settings.SetOrganizationDefaultLocaleAsync(_owner.ToActor(), "it", CancellationToken.None);

        // Assert
        Assert.That(result.Failure?.Code, Is.EqualTo(IdentityErrorCodes.LocaleUnsupported));
        Assert.That(result.Failure?.Details.Single().Path, Is.EqualTo("defaultLocale"));
    }

    [Test]
    public async Task ResolveForPerson_PrefersThePersonThenTheOrganization_AndIgnoresOtherOrganizations()
    {
        // Arrange
        var member = await _host.AddUserAsync(_owner.ToActor());
        await Settings.SetOrganizationDefaultLocaleAsync(_owner.ToActor(), "de", CancellationToken.None);

        // Act
        var fallback = await Settings.ResolveForPersonAsync(_owner.OrganizationId, member.PersonId, CancellationToken.None);
        await Settings.SetPersonPreferenceAsync(member.ToActor(), "es", CancellationToken.None);
        var own = await Settings.ResolveForPersonAsync(_owner.OrganizationId, member.PersonId, CancellationToken.None);
        var otherOrg = await Settings.ResolveForPersonAsync(Guid.NewGuid(), member.PersonId, CancellationToken.None);
        var stranger = await Settings.ResolveForPersonAsync(_owner.OrganizationId, Guid.NewGuid(), CancellationToken.None);

        // Assert
        Assert.That(fallback, Is.EqualTo("de"));
        Assert.That(own, Is.EqualTo("es"));
        Assert.That(otherOrg, Is.EqualTo("zh-Hant"));
        Assert.That(stranger, Is.EqualTo("de"));
    }

    [Test]
    public async Task BrokenValuesInTheDatabase_AreTreatedAsUnset()
    {
        // Arrange：資料庫被手動改壞。
        await using (var db = await _host.CreateDbContextAsync())
        {
            await db.People.Where(p => p.Id == _owner.PersonId).ExecuteUpdateAsync(s => s.SetProperty(p => p.Locale, "klingon"));
            await db.Organizations.Where(o => o.Id == _owner.OrganizationId).ExecuteUpdateAsync(s => s.SetProperty(o => o.DefaultLocale, "xx"));
        }

        // Act
        var user = await _host.Authentication.SignInAsync(TestData.Owner.Email, TestData.Owner.Password, CancellationToken.None);
        var resolved = await Settings.ResolveForPersonAsync(_owner.OrganizationId, _owner.PersonId, CancellationToken.None);

        // Assert
        Assert.That(user!.LocalePreference, Is.Null);
        Assert.That(user.OrganizationLocale, Is.EqualTo(Locales.Source));
        Assert.That(resolved, Is.EqualTo(Locales.Source));
    }
}
