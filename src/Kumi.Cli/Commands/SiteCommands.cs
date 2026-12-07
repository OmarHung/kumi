using System.Text.Json;
using System.Text.Json.Nodes;
using Kumi.Cli.Api;
using Kumi.Cli.Output;

namespace Kumi.Cli.Commands;

/// <summary>網站清單：列出、看、建立、改說明、連結專案與項目（改名、改網址、封存到網頁做）。</summary>
internal static class SiteCommands
{
    private const string FileOption = "file";
    private const string ProjectOption = "project";
    private const string ItemOption = "item";
    private const string DescriptionConflictCode = "site.description_conflict";

    public static readonly IReadOnlyList<CommandSpec> Specs =
    [
        new("site", "list", "列出網站（可以用名稱、網址或說明找）", "kumi site list [--search 文字] [--archived] [--json]",
            [new("search", "文字", "比對名稱、網址與說明"), new("archived", "", "也列封存的（排在後面）")], 0, 0, ListAsync),
        new("site", "view", "看一個網站：說明、連結的專案與項目", "kumi site view 編號 [--json]", [], 1, 1, ViewAsync),
        new("site", "create", "建立網站", "kumi site create 名稱 [--url 網址] [--file 說明檔] [--json]",
            [new("url", "網址", "主要網址"), new(FileOption, "檔案", "從檔案讀說明（- 是標準輸入）")], 1, 1, CreateAsync),
        new("site", "describe", "改網站的說明（Markdown）；不要寫密碼與金鑰",
            "kumi site describe 編號 (--file 檔案 | --clear) [--revision 版本] [--json]",
            [new(FileOption, "檔案", "從檔案讀說明（- 是標準輸入）"), new("clear", "", "清掉說明"),
             new("revision", "版本", "kumi site view 看到的說明版本；說明在那之後被改過就不寫")], 1, 1, DescribeAsync),
        new("site", "link", "把網站連到專案或項目", "kumi site link 編號 (--project 代號 | --item 項目編號) [--json]",
            [new(ProjectOption, "代號", "專案代號"), new(ItemOption, "項目編號", "項目編號")], 1, 1, call => LinkAsync(call, unlink: false)),
        new("site", "unlink", "取消網站與專案或項目的連結", "kumi site unlink 編號 (--project 代號 | --item 項目編號) [--json]",
            [new(ProjectOption, "代號", "專案代號"), new(ItemOption, "項目編號", "項目編號")], 1, 1, call => LinkAsync(call, unlink: true)),
    ];

    private static async Task<int> ListAsync(CommandCall call)
    {
        var query = new List<KeyValuePair<string, string>>();
        if (call.Arguments.Value("search") is { } search)
        {
            query.Add(new("q", search));
        }

        if (call.Arguments.Has("archived"))
        {
            query.Add(new("archived", "1"));
        }

        var sites = await call.Api.GetAsync("sites", query, call.CancellationToken);
        if (call.Json)
        {
            await JsonOutput.WriteAsync(call.Out, sites);
            return ExitCodes.Success;
        }

        var entries = sites.Items();
        if (entries.Count == 0)
        {
            await call.Out.WriteLineAsync("沒有符合的網站。");
            return ExitCodes.Success;
        }

        // 摘錄只有搜尋比對到說明時才有；整份清單都沒有就不佔一欄。
        var withSnippet = entries.Any(entry => entry.Text("snippet") is not null);
        string[] headers = withSnippet ? ["編號", "名稱", "網址", "專案", "摘錄"] : ["編號", "名稱", "網址", "專案"];
        var rows = entries.Select(entry => (IReadOnlyList<string>)[.. RowOf(entry, withSnippet)]).ToArray();
        await TextTable.WriteAsync(call.Out, headers, rows);
        return ExitCodes.Success;
    }

    private static IEnumerable<string> RowOf(JsonElement entry, bool withSnippet)
    {
        var name = entry.Display("name") + (entry.Text("archivedAt") is null ? string.Empty : "（已封存）");
        var projects = string.Join(",", entry.List("projects").Select(project => project.Display("key")));
        yield return $"{entry.Number("number")}";
        yield return name;
        yield return entry.Text("url") ?? "-";
        yield return projects.Length == 0 ? "-" : projects;
        if (withSnippet)
        {
            yield return entry.Text("snippet") ?? string.Empty;
        }
    }

    private static async Task<int> ViewAsync(CommandCall call)
    {
        var site = await call.Api.GetAsync(SitePath(call), null, call.CancellationToken);
        if (call.Json)
        {
            await JsonOutput.WriteAsync(call.Out, site);
            return ExitCodes.Success;
        }

        await WriteHeaderAsync(call, site);
        await WriteDescriptionAsync(call, site);
        await WriteProjectsAsync(call, site);
        await WriteItemsAsync(call, site);
        return ExitCodes.Success;
    }

    private static async Task WriteHeaderAsync(CommandCall call, JsonElement site)
    {
        var output = call.Out;
        await output.WriteLineAsync($"#{site.Number("number")} {site.Display("name")}");
        await output.WriteLineAsync($"網址：{site.Text("url") ?? "-"}");
        await output.WriteLineAsync($"已封存：{(site.Text("archivedAt") is null ? "否" : "是")}");
        var by = site.Get("updatedBy")?.Display("displayName") ?? "-";
        await output.WriteLineAsync($"最後更新：{by} 於 {JsonAccess.Moment(site.Text("updatedAt"))}");
        await output.WriteLineAsync($"說明的版本：{site.Number("descriptionRevision") ?? 0}");
    }

    private static async Task WriteDescriptionAsync(CommandCall call, JsonElement site)
    {
        await call.Out.WriteLineAsync();
        if (site.Text("description") is not { } description)
        {
            await call.Out.WriteLineAsync("（沒有說明）");
            return;
        }

        await call.Out.WriteAsync(description.EndsWith('\n') ? description : description + "\n");
    }

    private static async Task WriteProjectsAsync(CommandCall call, JsonElement site)
    {
        var projects = site.List("projects");
        await call.Out.WriteLineAsync();
        if (projects.Count == 0)
        {
            await call.Out.WriteLineAsync("沒有連結的專案。");
            return;
        }

        var rows = projects
            .Select(project => (IReadOnlyList<string>)[project.Display("key"), project.Display("name") + (project.Flag("isArchived") ? "（已封存）" : string.Empty)])
            .ToArray();
        await TextTable.WriteAsync(call.Out, ["專案", "名稱"], rows);
    }

    private static async Task WriteItemsAsync(CommandCall call, JsonElement site)
    {
        var items = site.List("items");
        await call.Out.WriteLineAsync();
        if (items.Count == 0)
        {
            await call.Out.WriteLineAsync("沒有連結的項目。");
            return;
        }

        var rows = items
            .Select(item => (IReadOnlyList<string>)
                [item.Display("key"), item.Display("title"), item.Text("stateName") ?? item.Display("state"), item.Get("assignee")?.Display("displayName") ?? "-"])
            .ToArray();
        await TextTable.WriteAsync(call.Out, ["項目", "標題", "狀態", "負責人"], rows);
        var count = site.Number("itemCount") ?? items.Count;
        if (count > items.Count)
        {
            await call.Out.WriteLineAsync($"共 {count} 個，列出最近更新的 {items.Count} 個。");
        }
    }

    private static async Task<int> CreateAsync(CommandCall call)
    {
        var body = new JsonObject { ["name"] = call.Arguments.Positionals[0] };
        if (call.Arguments.Value("url") is { } url)
        {
            body["url"] = url;
        }

        if (call.Arguments.Value(FileOption) is { } file)
        {
            body["description"] = await ReadTextAsync(call, file);
        }

        var site = await call.Api.PostAsync("sites", body, call.CancellationToken);
        if (call.Json)
        {
            await JsonOutput.WriteAsync(call.Out, site);
        }
        else
        {
            await call.Out.WriteLineAsync($"已建立網站 #{site.Number("number")}「{site.Display("name")}」。");
        }

        return ExitCodes.Success;
    }

    private static async Task<int> DescribeAsync(CommandCall call)
    {
        var hasFile = call.Arguments.Has(FileOption);
        var clear = call.Arguments.Has("clear");
        if (hasFile == clear)
        {
            throw CliException.Usage("--file 與 --clear 要二選一。用法：kumi site describe 編號 (--file 檔案 | --clear)");
        }

        var body = new JsonObject { ["description"] = clear ? null : await ReadTextAsync(call, call.Arguments.Required(FileOption)) };
        if (call.Arguments.Value("revision") is { } revision)
        {
            body["expectedDescriptionRevision"] = long.TryParse(revision, out var number) && number >= 0
                ? number
                : throw CliException.Usage($"--revision 要是 0 以上的整數，收到：{revision}。");
        }

        JsonElement site;
        try
        {
            site = await call.Api.PatchAsync(SitePath(call), body, call.CancellationToken);
        }
        catch (CliException exception) when (exception.Code == DescriptionConflictCode)
        {
            throw new CliException(
                exception.ExitCode,
                $"{exception.Message} 說明在你讀了之後被改過：先用 kumi site view {call.Arguments.Positionals[0]} 看最新的說明與版本，再帶 --revision 重送。",
                exception.Details, exception.Code, exception.HttpStatus);
        }

        if (call.Json)
        {
            await JsonOutput.WriteAsync(call.Out, site);
        }
        else
        {
            await call.Out.WriteLineAsync(clear
                ? $"已清除網站 #{site.Number("number")} 的說明。"
                : $"已更新網站 #{site.Number("number")} 的說明（版本 {site.Number("descriptionRevision")}）。");
        }

        return ExitCodes.Success;
    }

    private static async Task<int> LinkAsync(CommandCall call, bool unlink)
    {
        var project = call.Arguments.Value(ProjectOption);
        var item = call.Arguments.Value(ItemOption);
        if ((project is null) == (item is null))
        {
            throw CliException.Usage("--project 與 --item 要二選一。");
        }

        var basePath = SitePath(call);
        var (path, body, target) = project is not null
            ? ($"{basePath}/projects", new JsonObject { ["projectKey"] = project }, $"專案 {project}")
            : ($"{basePath}/items", new JsonObject { ["itemKey"] = item }, $"項目 {item}");
        var site = unlink
            ? await call.Api.DeleteAsync($"{path}/{Uri.EscapeDataString(project ?? item!)}", call.CancellationToken)
            : await call.Api.PostAsync(path, body, call.CancellationToken);
        if (call.Json)
        {
            await JsonOutput.WriteAsync(call.Out, site);
        }
        else
        {
            var number = site.Number("number");
            await call.Out.WriteLineAsync(unlink ? $"已取消網站 #{number} 與{target}的連結。" : $"已把網站 #{number} 連到{target}。");
        }

        return ExitCodes.Success;
    }

    private static string SitePath(CommandCall call) =>
        long.TryParse(call.Arguments.Positionals[0], out var number) && number > 0
            ? $"sites/{number}"
            : throw CliException.Usage($"網站編號要是正整數（kumi site list 看得到），收到：{call.Arguments.Positionals[0]}。");

    /// <summary>空白的內容不送：標準輸入忘了接內容時，不該悄悄把原本的說明清掉，要清請用 --clear。</summary>
    private static async Task<string> ReadTextAsync(CommandCall call, string file)
    {
        var text = file == "-"
            ? await call.Context.In.ReadToEndAsync(call.CancellationToken)
            : await ReadFileAsync(call, file);
        return string.IsNullOrWhiteSpace(text)
            ? throw CliException.Usage("要寫的說明是空白的。要清掉說明請用 --clear。")
            : text;
    }

    private static async Task<string> ReadFileAsync(CommandCall call, string file)
    {
        var fullPath = Path.GetFullPath(file, call.Context.WorkingDirectory);
        try
        {
            return await File.ReadAllTextAsync(fullPath, call.CancellationToken);
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
        {
            throw new CliException(ExitCodes.Error, $"讀不到檔案 {file}：{exception.Message}");
        }
    }
}
