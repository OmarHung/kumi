using Kumi.Abstractions;

namespace Kumi.Identity.Tests;

/// <summary>語系清單與對應規則。清單與規則要和網頁的 <c>web/src/i18n/locales.ts</c> 一致，兩邊各有測試釘住同一份。</summary>
[TestFixture]
public sealed class LocalesTests
{
    [Test]
    public void All_IsTheEightSupportedLocalesInMenuOrder()
    {
        Assert.That(Locales.All, Is.EqualTo(new[] { "zh-Hant", "zh-Hans", "en", "ja", "ko", "fr", "de", "es" }));
        Assert.That(Locales.Source, Is.EqualTo("zh-Hant"));
    }

    [TestCase("zh-Hant", true)]
    [TestCase("en", true)]
    [TestCase("es", true)]
    [TestCase("EN", false)]
    [TestCase("zh-hant", false)]
    [TestCase("en-GB", false)]
    [TestCase("pseudo", false)]
    [TestCase("", false)]
    [TestCase(null, false)]
    public void IsSupported_OnlyAcceptsExactCodes(string? locale, bool expected) =>
        Assert.That(Locales.IsSupported(locale), Is.EqualTo(expected));

    [TestCase("zh-TW", "zh-Hant")]
    [TestCase("zh-HK", "zh-Hant")]
    [TestCase("zh-MO", "zh-Hant")]
    [TestCase("zh-Hant", "zh-Hant")]
    [TestCase("zh-Hant-TW", "zh-Hant")]
    [TestCase("zh", "zh-Hant")]
    [TestCase("zh-CN", "zh-Hans")]
    [TestCase("zh-SG", "zh-Hans")]
    [TestCase("zh-Hans", "zh-Hans")]
    [TestCase("zh-Hans-HK", "zh-Hans")]
    [TestCase("zh-MY", "zh-Hans")]
    [TestCase("zh_tw", "zh-Hant")]
    [TestCase("en-GB", "en")]
    [TestCase("EN-us", "en")]
    [TestCase("ja-JP", "ja")]
    [TestCase("ko", "ko")]
    [TestCase("fr-CA", "fr")]
    [TestCase("de-AT", "de")]
    [TestCase("es-419", "es")]
    [TestCase("  en  ", "en")]
    [TestCase("it", null)]
    [TestCase("*", null)]
    [TestCase("", null)]
    [TestCase("   ", null)]
    [TestCase(null, null)]
    public void Match_MapsTagsToSupportedLocales(string? tag, string? expected) =>
        Assert.That(Locales.Match(tag), Is.EqualTo(expected));

    [Test]
    public void FromAcceptLanguage_PicksHighestQualityThenFirstAppearance()
    {
        Assert.That(Locales.FromAcceptLanguage("fr;q=0.5, ja;q=0.9, en;q=0.9"), Is.EqualTo("ja"));
        Assert.That(Locales.FromAcceptLanguage("en;q=0.2, ko"), Is.EqualTo("ko"));
    }

    [Test]
    public void FromAcceptLanguage_SkipsUnsupportedZeroQualityAndBrokenEntries()
    {
        Assert.That(Locales.FromAcceptLanguage("it, ja;q=0, en;q=0.1"), Is.EqualTo("en"));
        Assert.That(Locales.FromAcceptLanguage(";q=1, en;q=abc, ;;, de;q=0.3"), Is.EqualTo("de"));
        Assert.That(Locales.FromAcceptLanguage("en;q=1.5, fr;q=0.4"), Is.EqualTo("fr"));
        Assert.That(Locales.FromAcceptLanguage("zh-TW,zh;q=0.9,en;q=0.8"), Is.EqualTo("zh-Hant"));
    }

    [TestCase(null)]
    [TestCase("")]
    [TestCase("*")]
    [TestCase("it, pt;q=0.8")]
    public void FromAcceptLanguage_WithNothingUsable_IsNull(string? header) =>
        Assert.That(Locales.FromAcceptLanguage(header), Is.Null);

    [Test]
    public void CultureOf_EverySupportedLocale_Resolves()
    {
        foreach (var locale in Locales.All)
        {
            Assert.That(Locales.CultureOf(locale).Name, Does.StartWith(locale.Split('-')[0]));
        }
    }

    [TestCase("en-GB")]
    [TestCase("pseudo")]
    [TestCase("")]
    [TestCase(null)]
    public void CultureOf_UnsupportedLocale_Throws(string? locale) =>
        Assert.Throws<ArgumentException>(() => Locales.CultureOf(locale!));
}
