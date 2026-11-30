using System.Text.Json;
using System.Text.Json.Nodes;
using PmTool.Cli.Api;
using PmTool.Cli.Documents;
using PmTool.Cli.Output;

namespace PmTool.Cli.Commands;

internal static class ProjectCommands
{
    public static readonly IReadOnlyList<CommandSpec> Specs =
    [
        new("project", "list", "列出看得到的專案（封存的會標出來）", "kumi project list [--json]", [], 0, 0, ListAsync),
        new("project", "templates", "列出新增專案能用的內建模板", "kumi project templates [--json]", [], 0, 0, TemplatesAsync),
        new("project", "create", "新增專案（組織管理員）：用模板、藍圖檔，或複製既有專案的藍圖",
            "kumi project create 代號 --name 名稱 [--template key | --blueprint 檔案 | --from 代號] [--examples] [--description-file 檔案] [--json]",
            [new("name", "名稱", "專案名稱"), new("template", "key", "內建模板（預設 blank，空白專案）"),
             new("blueprint", "檔案", "藍圖檔（YAML 或 JSON，kumi blueprint export 的輸出也可以），- 是標準輸入"),
             new("from", "代號", "複製這個專案的藍圖（只複製結構，不含成員與項目）"),
             new("examples", "", "附上模板的範例項目（只能配 --template）"),
             new("description-file", "檔案", "專案說明（一般文字，檔案內容），- 是標準輸入")], 1, 1, CreateAsync),
        new("project", "rename", "改專案的名稱", "kumi project rename 代號 --name 名稱 [--json]",
            [new("name", "名稱", "新的專案名稱")], 1, 1, RenameAsync),
        new("project", "archive", "封存專案（封存後只能看，不能再改）", "kumi project archive 代號 [--json]", [], 1, 1, ArchiveAsync),
        new("project", "unarchive", "取消封存專案", "kumi project unarchive 代號 [--json]", [], 1, 1, UnarchiveAsync),
    ];

    private static async Task<int> ListAsync(CommandCall call)
    {
        var projects = await call.Api.GetAsync("projects", null, call.CancellationToken);
        if (call.Json)
        {
            await JsonOutput.WriteAsync(call.Out, projects);
            return ExitCodes.Success;
        }

        var rows = projects.Items()
            .Select(project => (IReadOnlyList<string>)
                [project.Display("key"), NameWithArchiveMark(project), project.Display("blueprintVersion"), Labels.ProjectRole(project.Text("myRole"))])
            .ToArray();
        await TextTable.WriteAsync(call.Out, ["代號", "名稱", "藍圖版本", "我的角色"], rows);
        return ExitCodes.Success;
    }

    private static async Task<int> TemplatesAsync(CommandCall call)
    {
        var templates = await call.Api.GetAsync("templates", null, call.CancellationToken);
        if (call.Json)
        {
            await JsonOutput.WriteAsync(call.Out, templates);
            return ExitCodes.Success;
        }

        var rows = templates.Items()
            .Select(template => (IReadOnlyList<string>)
                [template.Display("key"), template.Display("name"), (template.Number("exampleCount") ?? 0) is > 0 and var count ? count.ToString(System.Globalization.CultureInfo.InvariantCulture) : "-"])
            .ToArray();
        await TextTable.WriteAsync(call.Out, ["代號", "名稱", "範例"], rows);
        return ExitCodes.Success;
    }

    private static async Task<int> CreateAsync(CommandCall call)
    {
        var key = call.Arguments.Positionals[0];
        var name = call.Arguments.Required("name").Trim();
        if (name.Length == 0)
        {
            throw CliException.Usage("--name 不能是空白。");
        }

        var sources = new[] { "template", "blueprint", "from" }.Where(call.Arguments.Has).ToArray();
        if (sources.Length > 1)
        {
            throw CliException.Usage($"--{string.Join("、--", sources)} 只能給一個。");
        }

        if (call.Arguments.Has("examples") && sources.Length > 0 && sources[0] != "template")
        {
            throw CliException.Usage("--examples 只能配 --template。");
        }

        // 標準輸入只能讀一次：兩個都從它讀，後讀的拿到空字串，專案說明就被靜靜存成空的。
        if (call.Arguments.Value("blueprint") == "-" && call.Arguments.Value("description-file") == "-")
        {
            throw CliException.Usage("--blueprint 與 --description-file 不能同時讀標準輸入（-）；其中一個請改成檔案。");
        }

        var body = new JsonObject { ["key"] = key, ["name"] = name };
        await AddSourceAsync(call, body, sources.Length == 0 ? null : sources[0]);
        if (call.Arguments.Has("examples"))
        {
            body["includeExamples"] = true;
        }

        if (call.Arguments.Value("description-file") is { } descriptionFile)
        {
            body["description"] = await ReadDescriptionAsync(call, descriptionFile);
        }

        var project = await call.Api.PostAsync("projects", body, call.CancellationToken);
        return await ReportAsync(call, project, $"已建立專案 {project.Text("key") ?? key}（{project.Text("name") ?? name}）。");
    }

    private static async Task AddSourceAsync(CommandCall call, JsonObject body, string? source)
    {
        switch (source)
        {
            case "blueprint":
                var document = await DocumentText.ReadAsync(call.Arguments.Required("blueprint"), call.Context.In, call.CancellationToken);
                body["blueprint"] = new JsonObject
                {
                    ["text"] = document.Text,
                    ["format"] = document.Format == PmTool.Blueprint.DocumentFormat.Json ? "json" : "yaml",
                };
                break;
            case "from":
                body["copyFrom"] = call.Arguments.Required("from");
                break;
            default:
                body["template"] = call.Arguments.Value("template") ?? "blank";
                break;
        }
    }

    private static async Task<string> ReadDescriptionAsync(CommandCall call, string file)
    {
        if (file == "-")
        {
            return await call.Context.In.ReadToEndAsync(call.CancellationToken);
        }

        try
        {
            return await File.ReadAllTextAsync(Path.GetFullPath(file, call.Context.WorkingDirectory), call.CancellationToken);
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
        {
            throw new CliException(ExitCodes.Error, $"讀不到檔案 {file}：{exception.Message}");
        }
    }

    /// <summary>標在名稱後面而不是另開一欄：絕大多數專案沒封存，多一欄只會是一整排空白。</summary>
    internal static string NameWithArchiveMark(JsonElement project) =>
        project.Text("archivedAt") is null ? project.Display("name") : $"{project.Display("name")}（已封存）";

    private static async Task<int> RenameAsync(CommandCall call)
    {
        var key = call.Arguments.Positionals[0];
        var name = call.Arguments.Required("name").Trim();
        if (name.Length == 0)
        {
            throw CliException.Usage("--name 不能是空白。");
        }

        var project = await call.Api.PutAsync($"projects/{Uri.EscapeDataString(key)}/name", new JsonObject { ["name"] = name }, call.CancellationToken);
        return await ReportAsync(call, project, $"已把 {key} 改名為「{project.Text("name") ?? name}」。");
    }

    private static Task<int> ArchiveAsync(CommandCall call) => PostAsync(call, "archive", "已封存");

    private static Task<int> UnarchiveAsync(CommandCall call) => PostAsync(call, "unarchive", "已取消封存");

    private static async Task<int> PostAsync(CommandCall call, string action, string done)
    {
        var key = call.Arguments.Positionals[0];
        var project = await call.Api.PostAsync($"projects/{Uri.EscapeDataString(key)}/{action}", null, call.CancellationToken);
        return await ReportAsync(call, project, $"{done} {key}。");
    }

    private static async Task<int> ReportAsync(CommandCall call, JsonElement project, string message)
    {
        if (call.Json)
        {
            await JsonOutput.WriteAsync(call.Out, project);
        }
        else
        {
            await call.Out.WriteLineAsync(message);
        }

        return ExitCodes.Success;
    }
}
