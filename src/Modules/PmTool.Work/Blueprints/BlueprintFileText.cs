namespace PmTool.Work.Blueprints;

/// <summary>藍圖檔的文字在讀之前的整理。</summary>
internal static class BlueprintFileText
{
    private const char ByteOrderMark = '﻿';

    /// <summary>Windows 的記事本存檔會在開頭加 BOM；它不是文件的一部分，不拿掉的話 YAML 與 JSON 的解析都會失敗。</summary>
    public static string StripByteOrderMark(string text) =>
        text.Length > 0 && text[0] == ByteOrderMark ? text[1..] : text;
}
