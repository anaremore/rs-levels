#include "sierrachart.h"

#include <cctype>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <sstream>
#include <string>
#include <vector>

SCDLLName("VARIS Zones")

namespace
{
constexpr const char* VARIS_BUILD = "varis-sierra-2026-12-08.1";
constexpr int REQUEST_NONE = 0;
constexpr int REQUEST_FEED = 1;
constexpr int STATUS_LINE = 736000;
constexpr int DEBUG_LINE = 736001;
constexpr int HTTP_TIMEOUT_SEC = 10;

std::string Trim(const std::string& value)
{
    const char* whitespace = " \t\r\n";
    const size_t first = value.find_first_not_of(whitespace);
    if (first == std::string::npos)
        return "";
    const size_t last = value.find_last_not_of(whitespace);
    return value.substr(first, last - first + 1);
}

std::string Upper(std::string value)
{
    for (char& ch : value)
        ch = static_cast<char>(std::toupper(static_cast<unsigned char>(ch)));
    return value;
}

std::string CompactUpper(const std::string& value)
{
    std::string result;
    for (char ch : value)
    {
        const unsigned char unsignedCh = static_cast<unsigned char>(ch);
        if (std::isalnum(unsignedCh))
            result.push_back(static_cast<char>(std::toupper(unsignedCh)));
    }
    return result;
}

bool EqualsIgnoreCase(const char* first, const char* second)
{
    if (first == nullptr || second == nullptr)
        return false;

    while (*first && *second)
    {
        if (std::toupper(static_cast<unsigned char>(*first)) != std::toupper(static_cast<unsigned char>(*second)))
            return false;
        ++first;
        ++second;
    }
    return *first == 0 && *second == 0;
}

bool ContainsIgnoreCase(const char* text, const char* needle)
{
    if (text == nullptr || needle == nullptr || *needle == 0)
        return false;

    const size_t needleLength = std::strlen(needle);
    for (const char* position = text; *position; ++position)
    {
        size_t index = 0;
        while (index < needleLength && position[index] &&
               std::toupper(static_cast<unsigned char>(position[index])) == std::toupper(static_cast<unsigned char>(needle[index])))
        {
            ++index;
        }
        if (index == needleLength)
            return true;
    }
    return false;
}

int AtLeast(int minimum, int value)
{
    return value < minimum ? minimum : value;
}

double PositiveOr(double value, double fallback)
{
    return value > 0.0 ? value : fallback;
}

SCString CleanBaseUrl(const char* input)
{
    std::string value(input ? input : "");
    while (!value.empty() && value[value.size() - 1] == '/')
        value.pop_back();
    return value.c_str();
}

std::vector<std::string> SplitRow(const std::string& row)
{
    std::vector<std::string> fields;
    std::stringstream stream(row);
    std::string field;
    while (std::getline(stream, field, ','))
        fields.push_back(Trim(field));
    return fields;
}

std::vector<std::string> SplitLines(const SCString& body)
{
    std::vector<std::string> rows;
    std::string row;
    const char* text = body.GetChars();
    if (text == nullptr)
        return rows;

    for (const char* ch = text; *ch; ++ch)
    {
        if (*ch == '\r' || *ch == '\n')
        {
            const std::string trimmed = Trim(row);
            if (!trimmed.empty())
                rows.push_back(trimmed);
            row.clear();
            if (*ch == '\r' && ch[1] == '\n')
                ++ch;
        }
        else
        {
            row.push_back(*ch);
        }
    }

    const std::string trimmed = Trim(row);
    if (!trimmed.empty())
        rows.push_back(trimmed);
    return rows;
}

double FirstPositiveNumber(const std::string& value)
{
    const char* text = value.c_str();
    for (int i = 0; text[i] != 0; ++i)
    {
        const unsigned char ch = static_cast<unsigned char>(text[i]);
        if (!std::isdigit(ch) && text[i] != '-' && text[i] != '+' && text[i] != '.')
            continue;

        char* end = nullptr;
        const double parsed = std::strtod(text + i, &end);
        if (end != text + i && parsed > 0.0)
            return parsed;
    }

    return 0.0;
}

std::string ResponseShape(const SCString& body)
{
    const char* text = body.GetChars();
    if (text == nullptr)
        return "empty";

    for (int i = 0; text[i] != 0; ++i)
    {
        const unsigned char ch = static_cast<unsigned char>(text[i]);
        if (std::isspace(ch))
            continue;
        if (ch == '{' || ch == '[')
            return "json";
        if (std::isprint(ch))
            return std::string("text:") + static_cast<char>(ch);
        return "binary";
    }
    return "blank";
}

bool ResolveChartSymbol(SCStudyInterfaceRef sc, SCString& out)
{
    const char* chartSymbol = sc.Symbol.GetChars();
    if (ContainsIgnoreCase(chartSymbol, "MNQ"))
    {
        out = "MNQ";
        return true;
    }
    else if (ContainsIgnoreCase(chartSymbol, "MES"))
    {
        out = "MES";
        return true;
    }
    else if (ContainsIgnoreCase(chartSymbol, "ENQ") || ContainsIgnoreCase(chartSymbol, "NQ"))
    {
        out = "NQ";
        return true;
    }
    else if (ContainsIgnoreCase(chartSymbol, "EP") || ContainsIgnoreCase(chartSymbol, "ES"))
    {
        out = "ES";
        return true;
    }
    return false;
}

void ResolveStudySymbol(SCStudyInterfaceRef sc, const char* inputSymbol, bool followChartSymbol, SCString& out)
{
    if (followChartSymbol && ResolveChartSymbol(sc, out))
        return;

    if (inputSymbol != nullptr && *inputSymbol != 0 && !EqualsIgnoreCase(inputSymbol, "AUTO"))
    {
        out = inputSymbol;
        return;
    }

    if (ResolveChartSymbol(sc, out))
        return;

    out = "MES";
}

bool IsKnownFamilyOverride(const char* inputSymbol)
{
    if (inputSymbol == nullptr || *inputSymbol == 0)
        return false;
    return EqualsIgnoreCase(inputSymbol, "ES") ||
        EqualsIgnoreCase(inputSymbol, "MES") ||
        EqualsIgnoreCase(inputSymbol, "NQ") ||
        EqualsIgnoreCase(inputSymbol, "MNQ");
}

bool IsRiskIntervalKey(const std::string& key)
{
    return key == "RI" ||
        key == "RISKINTERVAL" ||
        key == "RISKINT" ||
        key == "STATRI" ||
        key == "STATRISKINTERVAL" ||
        key == "STATRISKINT";
}

bool IsDisplayStatKey(const std::string& key)
{
    return key == "STATE" ||
        key == "DD" ||
        key == "RI" ||
        key == "RISKINTERVAL" ||
        key == "RISKINT" ||
        key == "RES" ||
        key == "MRES" ||
        key == "WRES" ||
        key == "MAP" ||
        key == "MAPCODE" ||
        key == "STATRI" ||
        key == "STATRISKINTERVAL" ||
        key == "STATRISKINT";
}

double FindRiskInterval(const std::vector<std::string>& rows)
{
    for (const std::string& row : rows)
    {
        const std::vector<std::string> fields = SplitRow(row);
        if (fields.size() < 2)
            continue;

        const std::string key = CompactUpper(fields[0]);
        if (IsRiskIntervalKey(key))
            return FirstPositiveNumber(fields[1]);

        if ((key == "STAT" || key == "STATS") && fields.size() >= 3 && IsRiskIntervalKey(CompactUpper(fields[1])))
            return FirstPositiveNumber(fields[2]);
    }

    return 0.0;
}

std::string StatKeySummary(const std::vector<std::string>& rows)
{
    std::string summary;
    for (const std::string& row : rows)
    {
        const std::vector<std::string> fields = SplitRow(row);
        if (fields.empty())
            continue;

        std::string key = CompactUpper(fields[0]);
        if ((key == "STAT" || key == "STATS") && fields.size() >= 2)
            key += ":" + CompactUpper(fields[1]);

        if (!IsDisplayStatKey(key) && key.find("STAT:RI") != 0 && key.find("STAT:RISK") != 0)
            continue;

        if (!summary.empty())
            summary += "|";
        summary += key;
        if (summary.size() > 80)
        {
            summary += "|...";
            break;
        }
    }

    return summary.empty() ? "none" : summary;
}

std::string DisplaySymbol(const char* input)
{
    const std::string text = Upper(input ? input : "");
    return text.find("NQ") != std::string::npos ? "NQ" : "ES";
}

void DrawStationaryText(SCStudyInterfaceRef sc, int lineNumber, const char* text, COLORREF color, int x, int y, int fontSize)
{
    if (text == nullptr || text[0] == '\0')
    {
        sc.DeleteACSChartDrawing(sc.ChartNumber, TOOL_DELETE_CHARTDRAWING, lineNumber);
        return;
    }

    s_UseTool tool;
    tool.Clear();
    tool.ChartNumber = sc.ChartNumber;
    tool.DrawingType = DRAWING_STATIONARY_TEXT;
    tool.LineNumber = lineNumber;
    tool.AddMethod = UTAM_ADD_OR_ADJUST;
    tool.Region = sc.GraphRegion;
    tool.BeginDateTime = x;
    tool.BeginValue = y;
    tool.UseRelativeVerticalValues = 1;
    tool.Color = color;
    tool.FontSize = fontSize;
    tool.Text = text;
    sc.UseTool(tool);
}

void DrawStatus(SCStudyInterfaceRef sc, const char* text, COLORREF color)
{
    DrawStationaryText(sc, STATUS_LINE, text, color, 5, 8, 10);
}

void DrawDebug(SCStudyInterfaceRef sc, const char* text, bool show)
{
    if (!show)
    {
        sc.DeleteACSChartDrawing(sc.ChartNumber, TOOL_DELETE_CHARTDRAWING, DEBUG_LINE);
        return;
    }
    DrawStationaryText(sc, DEBUG_LINE, text, RGB(179, 229, 252), 5, 13, 9);
}
}

SCSFExport scsf_VARISZones(SCStudyInterfaceRef sc)
{
    SCInputRef ServiceUrl = sc.Input[0];
    SCInputRef Symbol = sc.Input[1];
    SCInputRef RefreshMs = sc.Input[2];
    SCInputRef ManualRiskInterval = sc.Input[3];
    SCInputRef UseApiRiskInterval = sc.Input[4];
    SCInputRef ResetHourEt = sc.Input[5];
    SCInputRef StaleSeconds = sc.Input[6];
    SCInputRef ShowStatus = sc.Input[7];
    SCInputRef ShowVwap = sc.Input[8];
    SCInputRef ShowLevel1Bands = sc.Input[9];
    SCInputRef ShowLevel2Bands = sc.Input[10];
    SCInputRef VwapColor = sc.Input[11];
    SCInputRef Level1BandColor = sc.Input[12];
    SCInputRef Level2BandColor = sc.Input[13];
    SCInputRef VwapWidth = sc.Input[14];
    SCInputRef BandWidth = sc.Input[15];
    SCInputRef FollowChartSymbol = sc.Input[16];
    SCInputRef ShowDebugStatus = sc.Input[17];
    SCInputRef Level1Multiplier = sc.Input[18];
    SCInputRef Level2Multiplier = sc.Input[19];
    SCInputRef Level3Multiplier = sc.Input[20];
    SCInputRef ShowLevel3Bands = sc.Input[21];
    SCInputRef Level3BandColor = sc.Input[22];

    SCSubgraphRef Vwap = sc.Subgraph[0];
    SCSubgraphRef UpperLevel1 = sc.Subgraph[1];
    SCSubgraphRef LowerLevel1 = sc.Subgraph[2];
    SCSubgraphRef UpperLevel2 = sc.Subgraph[3];
    SCSubgraphRef LowerLevel2 = sc.Subgraph[4];
    SCSubgraphRef UpperLevel3 = sc.Subgraph[5];
    SCSubgraphRef LowerLevel3 = sc.Subgraph[6];

    if (sc.SetDefaults)
    {
        sc.GraphName = "VARIS Zones";
        sc.StudyDescription = "Display-only VWAP bands using RS Levels risk interval. VARIS concept credited to IAmTheLiquidity2.";
        sc.AutoLoop = 0;
        sc.UpdateAlways = 1;
        sc.GraphRegion = 0;
        sc.GraphDrawType = GDT_CUSTOM;
        sc.DisplayStudyInputValues = 0;
        sc.DrawZeros = 0;

        ServiceUrl.Name = "Service URL";
        ServiceUrl.SetString("http://127.0.0.1:8765");

        Symbol.Name = "Symbol override (Auto, ES, MES, NQ, MNQ)";
        Symbol.SetString("Auto");

        FollowChartSymbol.Name = "Follow chart symbol";
        FollowChartSymbol.SetYesNo(1);

        RefreshMs.Name = "Refresh interval milliseconds";
        RefreshMs.SetInt(1000);
        RefreshMs.SetIntLimits(250, 60000);

        ManualRiskInterval.Name = "Manual Risk Interval points";
        ManualRiskInterval.SetFloat(25.0f);
        ManualRiskInterval.SetFloatLimits(0.001f, 10000.0f);

        UseApiRiskInterval.Name = "Use captured RI when available";
        UseApiRiskInterval.SetYesNo(1);

        ResetHourEt.Name = "Session reset hour ET";
        ResetHourEt.SetInt(18);
        ResetHourEt.SetIntLimits(0, 23);

        StaleSeconds.Name = "Local stale seconds";
        StaleSeconds.SetInt(82800);
        StaleSeconds.SetIntLimits(1, 86400);

        ShowStatus.Name = "Show status";
        ShowStatus.SetYesNo(1);

        ShowVwap.Name = "Show VWAP";
        ShowVwap.SetYesNo(1);

        ShowLevel1Bands.Name = "Show Level 1 RI bands";
        ShowLevel1Bands.SetYesNo(1);

        ShowLevel2Bands.Name = "Show Level 2 RI bands";
        ShowLevel2Bands.SetYesNo(1);

        ShowLevel3Bands.Name = "Show Level 3 RI bands";
        ShowLevel3Bands.SetYesNo(1);

        VwapColor.Name = "VWAP color";
        VwapColor.SetColor(RGB(255, 0, 0));

        Level1BandColor.Name = "Level 1 RI band color";
        Level1BandColor.SetColor(RGB(220, 220, 220));

        Level2BandColor.Name = "Level 2 RI band color";
        Level2BandColor.SetColor(RGB(120, 120, 120));

        Level3BandColor.Name = "Level 3 RI band color";
        Level3BandColor.SetColor(RGB(80, 80, 80));

        Level1Multiplier.Name = "Level 1 RI multiplier";
        Level1Multiplier.SetFloat(0.5f);
        Level1Multiplier.SetFloatLimits(0.001f, 10000.0f);

        Level2Multiplier.Name = "Level 2 RI multiplier";
        Level2Multiplier.SetFloat(1.0f);
        Level2Multiplier.SetFloatLimits(0.001f, 10000.0f);

        Level3Multiplier.Name = "Level 3 RI multiplier";
        Level3Multiplier.SetFloat(2.0f);
        Level3Multiplier.SetFloatLimits(0.001f, 10000.0f);

        VwapWidth.Name = "VWAP line width";
        VwapWidth.SetInt(1);
        VwapWidth.SetIntLimits(1, 5);

        BandWidth.Name = "Band line width";
        BandWidth.SetInt(1);
        BandWidth.SetIntLimits(1, 5);

        ShowDebugStatus.Name = "Show debug status";
        ShowDebugStatus.SetYesNo(0);

        Vwap.Name = "VWAP";
        UpperLevel1.Name = "Upper Level 1 RI";
        LowerLevel1.Name = "Lower Level 1 RI";
        UpperLevel2.Name = "Upper Level 2 RI";
        LowerLevel2.Name = "Lower Level 2 RI";
        UpperLevel3.Name = "Upper Level 3 RI";
        LowerLevel3.Name = "Lower Level 3 RI";
        for (int i = 0; i < 7; ++i)
        {
            sc.Subgraph[i].DrawStyle = DRAWSTYLE_LINE;
            sc.Subgraph[i].DrawZeros = 0;
        }
        return;
    }

    int& requestState = sc.GetPersistentInt(1);
    int& lastRequestSeconds = sc.GetPersistentInt(2);
    int& lastFeedSeconds = sc.GetPersistentInt(3);
    int& migratedFollowChartSymbol = sc.GetPersistentInt(4);
    double& capturedRiskInterval = sc.GetPersistentDouble(1);
    SCString& sourceState = sc.GetPersistentSCString(1);
    SCString& lastIssue = sc.GetPersistentSCString(2);
    SCString& lastResolvedSymbol = sc.GetPersistentSCString(3);
    SCString& lastRequestPath = sc.GetPersistentSCString(4);
    SCString& lastFeedDebug = sc.GetPersistentSCString(5);

    if (migratedFollowChartSymbol == 0)
    {
        if (IsKnownFamilyOverride(Symbol.GetString()))
            Symbol.SetString("Auto");
        FollowChartSymbol.SetYesNo(1);
        migratedFollowChartSymbol = 1;
    }

    const int nowSeconds = sc.CurrentSystemDateTime.GetTimeInSeconds();
    const int refreshSeconds = AtLeast(1, RefreshMs.GetInt() / 1000);
    SCString requestSymbol;
    ResolveStudySymbol(sc, Symbol.GetString(), FollowChartSymbol.GetYesNo() != 0, requestSymbol);

    const char* lastResolvedText = lastResolvedSymbol.GetChars();
    const char* requestSymbolText = requestSymbol.GetChars();
    if (lastResolvedText == nullptr || requestSymbolText == nullptr || std::strcmp(lastResolvedText, requestSymbolText) != 0)
    {
        capturedRiskInterval = 0.0;
        lastFeedSeconds = 0;
        requestState = REQUEST_NONE;
        sourceState = "unknown";
        lastIssue = "";
        lastRequestPath = "";
        lastFeedDebug = "";
        sc.HTTPResponse = "";
        lastResolvedSymbol = requestSymbol;
    }

    if (lastRequestSeconds > 0 && nowSeconds < lastRequestSeconds)
    {
        requestState = REQUEST_NONE;
        lastRequestSeconds = 0;
    }

    if (requestState == REQUEST_NONE && (lastRequestSeconds == 0 || nowSeconds - lastRequestSeconds >= refreshSeconds))
    {
        const SCString baseUrl = CleanBaseUrl(ServiceUrl.GetString());
        SCString path;
        SCString url;
        path.Format("/sierra/%s", requestSymbol.GetChars());
        url.Format("%s%s", baseUrl.GetChars(), path.GetChars());
        sc.HTTPResponse = "";
        sc.MakeHTTPRequest(url);
        requestState = REQUEST_FEED;
        lastRequestPath = path;
        lastFeedDebug.Format("feed pending %s", lastRequestPath.GetChars());
        lastRequestSeconds = nowSeconds;
    }

    if (requestState != REQUEST_NONE && sc.HTTPResponse.GetLength() == 0 && nowSeconds - lastRequestSeconds >= HTTP_TIMEOUT_SEC)
    {
        lastIssue = "HTTP timeout";
        lastFeedDebug.Format("feed timeout %s", lastRequestPath.GetChars());
        requestState = REQUEST_NONE;
        sc.HTTPResponse = "";
    }

    if (requestState == REQUEST_FEED && sc.HTTPResponse.GetLength() > 0)
    {
        const int responseLength = sc.HTTPResponse.GetLength();
        const std::vector<std::string> rows = SplitLines(sc.HTTPResponse);
        const int rawRowCount = static_cast<int>(rows.size());
        const std::string shape = ResponseShape(sc.HTTPResponse);
        const double nextRi = FindRiskInterval(rows);
        const bool hasRiskInterval = nextRi > 0.0;
        const std::string statKeys = StatKeySummary(rows);
        sourceState = "sierra";
        if (nextRi > 0.0)
            capturedRiskInterval = nextRi;
        lastFeedSeconds = nowSeconds;
        lastIssue = "";
        lastFeedDebug.Format(
            "sierra %s len=%d rows=%d shape=%s stats=%s ri=%d parsedRi=%.2f",
            lastRequestPath.GetChars(),
            responseLength,
            rawRowCount,
            shape.c_str(),
            statKeys.c_str(),
            hasRiskInterval ? 1 : 0,
            nextRi);
        requestState = REQUEST_NONE;
        sc.HTTPResponse = "";
    }

    const bool apiEnabled = UseApiRiskInterval.GetYesNo() != 0;
    const bool hasCapturedRiskInterval = capturedRiskInterval > 0.0;
    const double riskInterval = apiEnabled
        ? PositiveOr(capturedRiskInterval, ManualRiskInterval.GetFloat())
        : ManualRiskInterval.GetFloat();
    const double level1Risk = riskInterval * PositiveOr(Level1Multiplier.GetFloat(), 0.5);
    const double level2Risk = riskInterval * PositiveOr(Level2Multiplier.GetFloat(), 1.0);
    const double level3Risk = riskInterval * PositiveOr(Level3Multiplier.GetFloat(), 2.0);
    const int resetHour = ResetHourEt.GetInt();

    Vwap.PrimaryColor = VwapColor.GetColor();
    UpperLevel1.PrimaryColor = Level1BandColor.GetColor();
    LowerLevel1.PrimaryColor = Level1BandColor.GetColor();
    UpperLevel2.PrimaryColor = Level2BandColor.GetColor();
    LowerLevel2.PrimaryColor = Level2BandColor.GetColor();
    UpperLevel3.PrimaryColor = Level3BandColor.GetColor();
    LowerLevel3.PrimaryColor = Level3BandColor.GetColor();
    Vwap.LineWidth = static_cast<unsigned short>(VwapWidth.GetInt());
    for (int i = 1; i < 7; ++i)
        sc.Subgraph[i].LineWidth = static_cast<unsigned short>(BandWidth.GetInt());

    double cumulativeTpv = 0.0;
    double cumulativeVolume = 0.0;
    for (int i = 0; i < sc.ArraySize; ++i)
    {
        const SCDateTime dateTime = sc.BaseDateTimeIn[i];
        const bool reset = i == 0 || (dateTime.GetHour() == resetHour && dateTime.GetMinute() == 0);
        const double typical = (static_cast<double>(sc.High[i]) + static_cast<double>(sc.Low[i]) + static_cast<double>(sc.Close[i])) / 3.0;
        const double volume = static_cast<double>(sc.Volume[i]);
        if (reset)
        {
            cumulativeTpv = typical * volume;
            cumulativeVolume = volume;
        }
        else
        {
            cumulativeTpv += typical * volume;
            cumulativeVolume += volume;
        }

        const double value = cumulativeVolume > 0.0 ? cumulativeTpv / cumulativeVolume : 0.0;
        Vwap[i] = ShowVwap.GetYesNo() != 0 ? static_cast<float>(value) : 0.0f;
        UpperLevel1[i] = ShowLevel1Bands.GetYesNo() != 0 ? static_cast<float>(value + level1Risk) : 0.0f;
        LowerLevel1[i] = ShowLevel1Bands.GetYesNo() != 0 ? static_cast<float>(value - level1Risk) : 0.0f;
        UpperLevel2[i] = ShowLevel2Bands.GetYesNo() != 0 ? static_cast<float>(value + level2Risk) : 0.0f;
        LowerLevel2[i] = ShowLevel2Bands.GetYesNo() != 0 ? static_cast<float>(value - level2Risk) : 0.0f;
        UpperLevel3[i] = ShowLevel3Bands.GetYesNo() != 0 ? static_cast<float>(value + level3Risk) : 0.0f;
        LowerLevel3[i] = ShowLevel3Bands.GetYesNo() != 0 ? static_cast<float>(value - level3Risk) : 0.0f;
    }

    if (ShowStatus.GetYesNo() != 0)
    {
        COLORREF color = RGB(76, 175, 80);
        SCString status;
        const bool stale = lastFeedSeconds == 0 || nowSeconds - lastFeedSeconds > AtLeast(1, StaleSeconds.GetInt()) || sourceState == "stale";
        if (lastIssue.GetLength())
        {
            color = RGB(242, 54, 69);
            status.Format("VARIS issue %s", lastIssue.GetChars());
        }
        else if (stale)
        {
            color = RGB(255, 152, 0);
            status.Format("VARIS stale %s RI %.2f", sourceState.GetLength() ? sourceState.GetChars() : "unknown", riskInterval);
        }
        else if (apiEnabled && !hasCapturedRiskInterval)
        {
            color = RGB(255, 152, 0);
            status.Format("VARIS %s manual RI %.2f (API RI missing)  %s", DisplaySymbol(requestSymbol.GetChars()).c_str(), riskInterval, VARIS_BUILD);
        }
        else if (!apiEnabled)
        {
            status.Format("VARIS %s manual RI %.2f  %s", DisplaySymbol(requestSymbol.GetChars()).c_str(), riskInterval, VARIS_BUILD);
        }
        else
        {
            status.Format("VARIS %s API RI %.2f  %s", DisplaySymbol(requestSymbol.GetChars()).c_str(), riskInterval, VARIS_BUILD);
        }
        DrawStatus(sc, status.GetChars(), color);
    }
    else
    {
        sc.DeleteACSChartDrawing(sc.ChartNumber, TOOL_DELETE_CHARTDRAWING, STATUS_LINE);
    }

    std::string debugLine;
    if (lastFeedDebug.GetLength())
        debugLine += lastFeedDebug.GetChars();
    if (!debugLine.empty())
        debugLine += " | ";
    debugLine += "build=";
    debugLine += VARIS_BUILD;
    DrawDebug(sc, debugLine.c_str(), ShowDebugStatus.GetYesNo() != 0);
}
