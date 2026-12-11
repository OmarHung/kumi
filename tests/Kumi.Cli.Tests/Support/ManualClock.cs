namespace Kumi.Cli.Tests;

/// <summary>手動撥的時鐘：和時間有關的指令用它測，不真的等。</summary>
internal sealed class ManualClock(DateTimeOffset start) : TimeProvider
{
    private DateTimeOffset _now = start;

    public override DateTimeOffset GetUtcNow() => _now;

    public void Advance(TimeSpan by) => _now += by;
}
