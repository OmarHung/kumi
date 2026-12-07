using Kumi.Abstractions;

namespace Kumi.Knowledge.Tests.Sites;

/// <summary>網站測試共用的小工具：建立失敗時讓測試直接停下來。</summary>
internal static class SiteTestKit
{
    public static async Task<SiteDetail> CreateAsync(
        this Org org, string name = "範例網站", string? url = null, string? description = null, Actor? actor = null)
    {
        var created = await org.Host.Sites.CreateAsync(actor ?? org.Admin, new NewSite(name, url, description), CancellationToken.None);
        Assert.That(created.Succeeded, Is.True, () => created.Failure!.Message);
        return created.Value;
    }

    public static T Succeeded<T>(this Result<T> result)
    {
        Assert.That(result.Succeeded, Is.True, () => $"{result.Failure!.Code}：{result.Failure.Message}");
        return result.Value;
    }

    public static string[] CodesOf(this Result<SiteDetail> result) =>
        [.. result.Failure!.Details.Select(d => d.Code)];
}
