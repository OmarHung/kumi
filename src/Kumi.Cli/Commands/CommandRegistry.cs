namespace Kumi.Cli.Commands;

internal static partial class CommandRegistry
{
    public static readonly IReadOnlyList<CommandSpec> All = Build();

    private static IReadOnlyList<CommandSpec> Build()
    {
        List<CommandSpec> specs =
        [
            .. AuthCommands.Specs,
            .. ProjectCommands.Specs,
            .. ProjectDescriptionCommands.Specs,
            .. SiteCommands.Specs,
            .. ItemCommands.Specs,
            .. CommentCommands.Specs,
            .. ItemRecoveryCommands.Specs,
            .. AttachmentCommands.Specs,
            .. SearchCommands.Specs,
            .. BlueprintCommands.Specs,
            .. ChangeSetCommands.Specs,
            .. ImportCommands.Specs,
            .. AgentCommands.Specs,
            .. AgentLoginCommands.Specs,
            .. HostCommands.Specs,
            .. UpdateCommand.Specs,
            .. UninstallCommand.Specs,
            .. LicensesCommand.Specs,
            .. SetupCommands.Specs,
            .. SkillCommands.Specs,
        ];
        AddExternal(specs);
        return specs;
    }

    // 不在這個 repo、另外編進同一個組件的指令從這裡接上；沒有實作時編譯器把這個呼叫整個拿掉。
    static partial void AddExternal(List<CommandSpec> specs);
}
