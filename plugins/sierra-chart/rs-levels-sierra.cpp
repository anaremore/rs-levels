#include "sierrachart.h"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <sstream>
#include <string>
#include <vector>

SCDLLName("RS Levels")

namespace
{
constexpr const char* RS_SIERRA_BUILD = "rs-levels-sierra-2026-12-08.10";
constexpr int RS_MAX_LEVELS = 500;
constexpr int RS_LINE_BASE = 730000;
constexpr int RS_LABEL_BASE = 731000;
constexpr int RS_STATUS_LINE = 732000;
constexpr int RS_ZONE_BASE = 733000;
constexpr int RS_STATS_LINE = 734000;
constexpr int RS_DEBUG_LINE = 735000;
constexpr int RS_REQUEST_NONE = 0;
constexpr int RS_REQUEST_FEED = 1;
constexpr int RS_HTTP_TIMEOUT_SEC = 10;
constexpr int RS_LABEL_FONT_SIZE = 9;
constexpr double RS_LABEL_HEIGHT_PX = 14.0;
constexpr int RS_STATS_HEADER_PTR_KEY = 1;
constexpr int RS_HEADER_OFFSET_X = 8;
constexpr int RS_HEADER_OFFSET_Y = 24;
constexpr int RS_HEADER_PAD_X = 10;
constexpr int RS_HEADER_PAD_Y = 6;
constexpr int RS_HEADER_LINE_GAP = 3;
constexpr int RS_HEADER_FONT_SIZE = 12;
constexpr int RS_HEADER_PAINT_GRACE_CALLS = 5;

// Subgraph indices: translucent fill pairs come first so VWAP and band lines
// draw cleanly on top of the shaded regions.
constexpr int SG_UPPER_FILL_TOP = 0;
constexpr int SG_UPPER_FILL_BOTTOM = 1;
constexpr int SG_LOWER_FILL_TOP = 2;
constexpr int SG_LOWER_FILL_BOTTOM = 3;
constexpr int SG_VWAP = 4;
constexpr int SG_UPPER_L1 = 5;
constexpr int SG_LOWER_L1 = 6;
constexpr int SG_UPPER_L2 = 7;
constexpr int SG_LOWER_L2 = 8;
constexpr int SG_UPPER_L3 = 9;
constexpr int SG_LOWER_L3 = 10;
constexpr int SG_TOTAL_COUNT = 11;

struct RsLevel
{
    std::string name;
    double price = 0.0;
    std::string kind = "unknown";
};

struct DisplayColors
{
    COLORREF dd;
    COLORREF hp;
    COLORREF mhp;
    COLORREF openClose;
    COLORREF reference;
    COLORREF yellowLine;
    COLORREF redLine;
    COLORREF cat;
    COLORREF bullZone;
    COLORREF bearZone;
    COLORREF other;
};

void DisableToolAutoLabels(s_UseTool& tool)
{
    tool.DisplayHorizontalLineValue = 0;
    tool.ShowTickDifference = 0;
    tool.ShowCurrencyValue = 0;
    tool.ShowPriceDifference = 0;
    tool.ShowPercentChange = 0;
    tool.ShowTimeDifference = 0;
    tool.ShowNumberOfBars = 0;
    tool.ShowAngle = 0;
    tool.ShowEndPointPrice = 0;
    tool.ShowEndPointDateTime = 0;
    tool.ShowEndPointDate = 0;
    tool.ShowEndPointTime = 0;
    tool.ShowPercent = 0;
    tool.ShowPrice = 0;
    tool.ShowVolume = 0;
    tool.ShowLabels = 0;
    tool.ShowLabelsAtEnd = 0;
    tool.ShowBeginMark = 0;
    tool.ShowEndMark = 0;
    tool.ClearExistingText = 1;
}

std::string Trim(const std::string& value)
{
    const char* whitespace = " \t\r\n";
    const size_t first = value.find_first_not_of(whitespace);
    if (first == std::string::npos)
        return "";
    const size_t last = value.find_last_not_of(whitespace);
    return value.substr(first, last - first + 1);
}

int AtLeast(int minimum, int value)
{
    return value < minimum ? minimum : value;
}

// Seconds from start to now on the 0..86399 time-of-day clock, wrapping past midnight.
int ElapsedSecondsOfDay(int start, int now)
{
    return now >= start ? now - start : 86400 - start + now;
}

double PositiveOr(double value, double fallback)
{
    return value > 0.0 ? value : fallback;
}

// Tick size with a fallback for charts that report none.
double SafeTick(double tick)
{
    return PositiveOr(tick, 0.01);
}

// Trading-session key for a bar, from its New York time in days (SCDateTime units).
// Bars at or after resetHour ET belong to the next day's session, so every bar from
// one session open to the next shares a key even when no bar lands exactly on the hour.
int SessionDayKey(double newYorkDays, int resetHour)
{
    const double day = std::floor(newYorkDays);
    const int hour = static_cast<int>(std::floor((newYorkDays - day) * 24.0 + 1e-6));
    return static_cast<int>(day) + (hour >= resetHour ? 1 : 0);
}

double HigherPrice(double first, double second)
{
    return first > second ? first : second;
}

double LowerPrice(double first, double second)
{
    return first < second ? first : second;
}

int ClampPercent(int value, int minimum, int maximum)
{
    if (value < minimum)
        return minimum;
    if (value > maximum)
        return maximum;
    return value;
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

std::string Upper(std::string value)
{
    std::transform(value.begin(), value.end(), value.begin(), [](unsigned char ch) {
        return static_cast<char>(std::toupper(ch));
    });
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
        if (end == text + i)
            continue;
        if (parsed > 0.0)
            return parsed;
        // Skip the whole non-positive number so "-25" is not re-read as 25.
        i = static_cast<int>(end - text) - 1;
    }

    return 0.0;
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

bool IsNumberedAlias(const std::string& compact, const char* prefix)
{
    const std::string textPrefix(prefix);
    if (compact == textPrefix)
        return true;
    if (compact.find(textPrefix) != 0 || compact.size() == textPrefix.size())
        return false;
    for (size_t index = textPrefix.size(); index < compact.size(); ++index)
    {
        if (!std::isdigit(static_cast<unsigned char>(compact[index])))
            return false;
    }
    return true;
}

std::string ReplaceAll(std::string value, const std::string& needle, const std::string& replacement)
{
    size_t position = 0;
    while ((position = value.find(needle, position)) != std::string::npos)
    {
        value.replace(position, needle.size(), replacement);
        position += replacement.size();
    }
    return value;
}

std::string InferKind(const std::string& name)
{
    const std::string upper = Upper(name);
    const std::string compact = CompactUpper(name);
    if (upper.find("MHP") != std::string::npos) return "mhp";
    if (upper.find("HP") != std::string::npos) return "hp";
    if (upper.find("DD") != std::string::npos) return "dd-band";
    if (upper.find("BRZ") != std::string::npos || upper.find("BEAR") != std::string::npos) return "zone-bear";
    if (upper.find("BZ") != std::string::npos || upper.find("BULL") != std::string::npos) return "zone-bull";
    if (upper.find("ZONE") != std::string::npos) return "zone";
    if (upper.find("CAT") != std::string::npos) return "cat";
    if (upper.find("YELLOW LINE") != std::string::npos || compact.find("YELLOWLINE") != std::string::npos || IsNumberedAlias(compact, "YL")) return "yellow-line";
    if (upper.find("RED LINE") != std::string::npos || compact.find("REDLINE") != std::string::npos || IsNumberedAlias(compact, "RL")) return "red-line";
    if (upper.find("OPEN") != std::string::npos || upper.find("CLOSE") != std::string::npos || upper.find("GAP") != std::string::npos) return "open-close";
    return "unknown";
}

std::string CanonicalKind(const std::string& kind)
{
    const std::string compact = CompactUpper(kind);
    if (compact == "DDBAND")
        return "dd-band";
    if (compact == "OPENCLOSE")
        return "open-close";
    if (compact == "YELLOWLINE")
        return "yellow-line";
    if (compact == "REDLINE")
        return "red-line";
    if (compact == "CATLINE")
        return "cat";
    if (compact == "ZONEBULL" || compact == "BULLZONE")
        return "zone-bull";
    if (compact == "ZONEBEAR" || compact == "BEARZONE")
        return "zone-bear";
    std::string lowered = Trim(kind);
    std::transform(lowered.begin(), lowered.end(), lowered.begin(), [](unsigned char ch) {
        return static_cast<char>(std::tolower(ch));
    });
    return lowered;
}

bool ShouldUseInferredKind(const std::string& explicitKind, const std::string& inferredKind)
{
    if (inferredKind.empty() || inferredKind == "unknown")
        return false;
    if (explicitKind.empty())
        return true;
    if (inferredKind == "yellow-line" || inferredKind == "red-line" || inferredKind == "cat")
        return explicitKind == "reference" || explicitKind == "unknown" || explicitKind == "open-close";
    return false;
}

std::string NormalizedKind(const std::string& name, const std::string& explicitKind)
{
    const std::string clean = CanonicalKind(explicitKind);
    const std::string inferred = InferKind(name);
    if (ShouldUseInferredKind(clean, inferred))
        return inferred;
    return clean.empty() ? inferred : clean;
}

std::string OpenCloseDedupeKey(const RsLevel& level)
{
    if (level.kind != "open-close")
        return "";
    const std::string upper = Upper(level.name);
    if (upper.find("PREVDAYCLOSE") != std::string::npos || upper.find("PREV DAY CLOSE") != std::string::npos)
        return "PREV-CLOSE";
    if (upper.find("MIDGAP") != std::string::npos || upper.find("HALFGAP") != std::string::npos || upper.find("HALF GAP") != std::string::npos)
        return "MID-GAP";
    if (upper.find("LASTOPEN") != std::string::npos || (upper.find("OPEN") != std::string::npos && upper.find("CLOSE") == std::string::npos))
        return "OPEN";
    if (upper.find("CLOSE") != std::string::npos)
        return "CLOSE";
    return "";
}

bool ContainsText(const std::vector<std::string>& values, const std::string& value)
{
    return std::find(values.begin(), values.end(), value) != values.end();
}

bool ParseLevelRow(const std::string& row, RsLevel& out)
{
    const std::vector<std::string> fields = SplitRow(row);
    if (fields.size() < 5 || fields[0].empty())
        return false;

    char* end = nullptr;
    const double price = std::strtod(fields[1].c_str(), &end);
    if (end == fields[1].c_str())
        return false;

    out.name = fields[0];
    out.price = price;
    out.kind = NormalizedKind(fields[0], fields.size() >= 6 ? fields[5] : "");
    return true;
}

std::vector<RsLevel> ParseLevelsRows(const std::vector<std::string>& rows)
{
    std::vector<RsLevel> levels;
    std::vector<std::string> openCloseKeys;
    for (const std::string& row : rows)
    {
        if (static_cast<int>(levels.size()) >= RS_MAX_LEVELS)
            break;
        RsLevel level;
        if (ParseLevelRow(row, level))
        {
            const std::string openCloseKey = OpenCloseDedupeKey(level);
            if (!openCloseKey.empty())
            {
                if (ContainsText(openCloseKeys, openCloseKey))
                    continue;
                openCloseKeys.push_back(openCloseKey);
            }
            levels.push_back(level);
        }
    }
    return levels;
}

std::string FormatMetric(const std::string& value)
{
    char* end = nullptr;
    const double parsed = std::strtod(value.c_str(), &end);
    if (end == value.c_str())
        return value;
    char buffer[32] = {};
    std::snprintf(buffer, sizeof(buffer), "%.2f", parsed);
    std::string text(buffer);
    while (text.size() > 1 && text.find('.') != std::string::npos && text[text.size() - 1] == '0')
        text.pop_back();
    if (!text.empty() && text[text.size() - 1] == '.')
        text.pop_back();
    return text;
}

std::string FormatFixedTwoDecimals(const std::string& value)
{
    char* end = nullptr;
    const double parsed = std::strtod(value.c_str(), &end);
    if (end == value.c_str())
        return value;
    char buffer[32] = {};
    std::snprintf(buffer, sizeof(buffer), "%.2f", parsed);
    return std::string(buffer);
}

std::string FormatSignedOneDecimal(const std::string& value)
{
    char* end = nullptr;
    const double parsed = std::strtod(value.c_str(), &end);
    if (end == value.c_str())
        return value;
    const double normalized = std::fabs(parsed) < 0.05 ? 0.0 : parsed;
    char buffer[32] = {};
    std::snprintf(buffer, sizeof(buffer), "%+.1f", normalized);
    return std::string(buffer);
}

COLORREF LiftColorTowardWhite(COLORREF color, double factor)
{
    const int r = static_cast<int>(GetRValue(color));
    const int g = static_cast<int>(GetGValue(color));
    const int b = static_cast<int>(GetBValue(color));
    const int liftedR = r + static_cast<int>(std::lround((255 - r) * factor));
    const int liftedG = g + static_cast<int>(std::lround((255 - g) * factor));
    const int liftedB = b + static_cast<int>(std::lround((255 - b) * factor));
    return RGB(
        ClampPercent(liftedR, 0, 255),
        ClampPercent(liftedG, 0, 255),
        ClampPercent(liftedB, 0, 255));
}

struct RsStats
{
    std::string map;
    std::string dd;
    std::string ri;
    std::string res;
    std::string wres;
    std::string mres;

    bool Empty() const
    {
        return map.empty() && dd.empty() && ri.empty() && res.empty() && wres.empty() && mres.empty();
    }

    void Clear()
    {
        map.clear();
        dd.clear();
        ri.clear();
        res.clear();
        wres.clear();
        mres.clear();
    }
};

struct HeaderSegment
{
    std::string text;
    COLORREF color = RGB(255, 255, 255);
    bool bold = false;
};

struct StatsHeaderState
{
    RsStats stats;
    bool visible = false;
    std::string fontFace = "Arial";
    std::vector<HeaderSegment> line1;
    std::vector<HeaderSegment> line2;
    // Paint diagnostics: how often Sierra Chart ran the paint callback, and
    // which path drew (0 none, 1 device context, 2 sc.Graphics).
    int paintCalls = 0;
    int paintPath = 0;
    int studyCallsWithoutPaint = 0;
};

void AssignStat(const std::string& name, const std::string& value, std::string& dd, std::string& ri, std::string& res, std::string& mres, std::string& wres, std::string& map)
{
    const std::string upper = Upper(name);
    if (upper == "MAP" || upper == "MAPCODE")
        map = value;
    else if (upper == "DD")
        dd = FormatFixedTwoDecimals(value);
    else if (upper == "RI" || upper == "RISKINTERVAL" || upper == "RISK INTERVAL")
        ri = FormatMetric(value);
    else if (upper == "RES")
        res = FormatSignedOneDecimal(value);
    else if (upper == "MRES")
        mres = FormatSignedOneDecimal(value);
    else if (upper == "WRES")
        wres = FormatSignedOneDecimal(value);
}

std::string DisplaySymbol(const char* input)
{
    const std::string upper = Upper(input ? input : "");
    return upper.find("NQ") != std::string::npos ? "NQ" : "ES";
}

RsStats ParseStats(const std::vector<std::string>& rows)
{
    RsStats stats;
    for (const std::string& row : rows)
    {
        const std::vector<std::string> fields = SplitRow(row);
        if (fields.size() >= 2)
            AssignStat(fields[0], fields[1], stats.dd, stats.ri, stats.res, stats.mres, stats.wres, stats.map);
    }
    return stats;
}

void AppendHeaderPair(
    std::vector<HeaderSegment>& line,
    const char* key,
    const std::string& value,
    COLORREF keyColor,
    COLORREF valueColor,
    bool valueBold,
    const char* separator)
{
    if (value.empty())
        return;
    if (!line.empty() && separator != nullptr && separator[0] != '\0')
        line.push_back({ separator, keyColor, false });
    line.push_back({ std::string(key) + " ", keyColor, false });
    line.push_back({ value, valueColor, valueBold });
}

void BuildStatsHeaderLines(
    StatsHeaderState& state,
    const char* symbol,
    bool stale,
    const DisplayColors& colors)
{
    state.line1.clear();
    state.line2.clear();
    if (state.stats.Empty())
    {
        state.visible = false;
        return;
    }

    const COLORREF labelColor = RGB(142, 153, 168);
    const COLORREF staleBadgeColor = RGB(255, 152, 0);
    const COLORREF staleValueColor = RGB(120, 128, 140);
    const bool valueBold = !stale;

    const COLORREF whiteValueColor = stale ? staleValueColor : colors.openClose;
    const COLORREF ddValueColor = stale ? staleValueColor : colors.dd;
    const COLORREF mresValueColor = stale ? staleValueColor : colors.mhp;
    const COLORREF wresValueColor = stale ? staleValueColor : LiftColorTowardWhite(colors.hp, 0.3);

    // Windows-1252 0xB7 is the middle dot glyph in Sierra Chart's ANSI GDI text output.
    state.line1.push_back({ DisplaySymbol(symbol) + " \xB7", labelColor, false });
    if (stale)
    {
        state.line1.push_back({ " ", labelColor, false });
        state.line1.push_back({ "STALE", staleBadgeColor, true });
    }

    bool firstLine1Pair = true;
    auto appendLine1 = [&](const char* key, const std::string& value, COLORREF valueColor) {
        if (value.empty())
            return;
        const char* sep = firstLine1Pair ? (stale ? "  " : " ") : "   ";
        firstLine1Pair = false;
        AppendHeaderPair(state.line1, key, value, labelColor, valueColor, valueBold, sep);
    };

    appendLine1("Map", state.stats.map, whiteValueColor);
    appendLine1("DD", state.stats.dd, ddValueColor);
    appendLine1("RI", state.stats.ri, whiteValueColor);

    AppendHeaderPair(state.line2, "Res", state.stats.res, labelColor, whiteValueColor, valueBold, "   ");
    AppendHeaderPair(state.line2, "WRes", state.stats.wres, labelColor, wresValueColor, valueBold, "   ");
    AppendHeaderPair(state.line2, "MRes", state.stats.mres, labelColor, mresValueColor, valueBold, "   ");

    state.visible = true;
}

// Plain Win32 GDI painter, the same pattern as Sierra Chart user studies that
// draw text with the device context. Every font and brush is selected out and
// deleted before returning.
bool PaintHeaderWithDeviceContext(HDC dc, SCStudyInterfaceRef sc, const StatsHeaderState& state)
{
    if (dc == nullptr)
        return false;

    const char* face = state.fontFace.empty() ? "Arial" : state.fontFace.c_str();
    const int pixelHeight = -MulDiv(RS_HEADER_FONT_SIZE, GetDeviceCaps(dc, LOGPIXELSY), 72);
    HFONT normalFont = CreateFontA(pixelHeight, 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE, DEFAULT_CHARSET,
        OUT_OUTLINE_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, DEFAULT_PITCH, face);
    HFONT boldFont = CreateFontA(pixelHeight, 0, 0, 0, FW_BOLD, FALSE, FALSE, FALSE, DEFAULT_CHARSET,
        OUT_OUTLINE_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, DEFAULT_PITCH, face);
    if (normalFont == nullptr || boldFont == nullptr)
    {
        if (normalFont != nullptr)
            DeleteObject(normalFont);
        if (boldFont != nullptr)
            DeleteObject(boldFont);
        return false;
    }

    HGDIOBJ priorFont = SelectObject(dc, normalFont);

    auto measureLine = [&](const std::vector<HeaderSegment>& line, std::vector<int>& widths, int& lineWidth, int& lineHeight) {
        widths.clear();
        lineWidth = 0;
        lineHeight = 0;
        for (const HeaderSegment& segment : line)
        {
            SelectObject(dc, segment.bold ? boldFont : normalFont);
            SIZE size = {};
            GetTextExtentPoint32A(dc, segment.text.c_str(), static_cast<int>(segment.text.size()), &size);
            widths.push_back(size.cx);
            lineWidth += size.cx;
            if (size.cy > lineHeight)
                lineHeight = size.cy;
        }
    };

    std::vector<int> line1Widths;
    std::vector<int> line2Widths;
    int line1Width = 0;
    int line1Height = 0;
    int line2Width = 0;
    int line2Height = 0;
    measureLine(state.line1, line1Widths, line1Width, line1Height);
    if (!state.line2.empty())
        measureLine(state.line2, line2Widths, line2Width, line2Height);
    if (line1Height <= 0)
        line1Height = 14;
    if (!state.line2.empty() && line2Height <= 0)
        line2Height = line1Height;

    const int contentWidth = line1Width > line2Width ? line1Width : line2Width;
    const int contentHeight = state.line2.empty() ? line1Height : (line1Height + RS_HEADER_LINE_GAP + line2Height);
    const int boxLeft = sc.StudyRegionLeftCoordinate + RS_HEADER_OFFSET_X;
    const int boxTop = sc.StudyRegionTopCoordinate + RS_HEADER_OFFSET_Y;

    RECT box = { boxLeft, boxTop, boxLeft + RS_HEADER_PAD_X * 2 + contentWidth, boxTop + RS_HEADER_PAD_Y * 2 + contentHeight };
    HBRUSH backing = CreateSolidBrush(RGB(16, 20, 26));
    if (backing != nullptr)
    {
        FillRect(dc, &box, backing);
        DeleteObject(backing);
    }

    const int priorMode = SetBkMode(dc, TRANSPARENT);
    const UINT priorAlign = SetTextAlign(dc, TA_LEFT | TA_TOP | TA_NOUPDATECP);
    const COLORREF priorColor = GetTextColor(dc);

    auto paintLine = [&](const std::vector<HeaderSegment>& line, const std::vector<int>& widths, int x, int y) {
        for (size_t i = 0; i < line.size(); ++i)
        {
            SelectObject(dc, line[i].bold ? boldFont : normalFont);
            ::SetTextColor(dc, line[i].color);
            TextOutA(dc, x, y, line[i].text.c_str(), static_cast<int>(line[i].text.size()));
            x += widths[i];
        }
    };

    const int textLeft = boxLeft + RS_HEADER_PAD_X;
    const int line1Top = boxTop + RS_HEADER_PAD_Y;
    paintLine(state.line1, line1Widths, textLeft, line1Top);
    if (!state.line2.empty())
        paintLine(state.line2, line2Widths, textLeft, line1Top + line1Height + RS_HEADER_LINE_GAP);

    ::SetTextColor(dc, priorColor);
    SetTextAlign(dc, priorAlign);
    SetBkMode(dc, priorMode);
    SelectObject(dc, priorFont);
    DeleteObject(normalFont);
    DeleteObject(boldFont);
    return true;
}

void SCDLLCALL DrawStatsHeaderGDI(HWND WindowHandle, HDC DeviceContext, SCStudyInterfaceRef sc)
{
    (void)WindowHandle;

    StatsHeaderState* state = reinterpret_cast<StatsHeaderState*>(sc.GetPersistentPointer(RS_STATS_HEADER_PTR_KEY));
    if (state == nullptr)
        return;
    ++state->paintCalls;
    state->studyCallsWithoutPaint = 0;
    if (!state->visible || state->line1.empty())
        return;

    if (PaintHeaderWithDeviceContext(DeviceContext, sc, *state))
    {
        state->paintPath = 1;
        return;
    }
    state->paintPath = 2;

    if (sc.Graphics.FillRectangleWithColor == nullptr ||
        sc.Graphics.DrawTextAt == nullptr ||
        sc.Graphics.GetTextSizeWithFont == nullptr ||
        sc.Graphics.SetTextFont == nullptr ||
        sc.Graphics.SetTextColor == nullptr ||
        sc.Graphics.SetBackgroundMode == nullptr ||
        sc.Graphics.SetTextAlign == nullptr)
    {
        return;
    }

    n_ACSIL::s_GraphicsFont normalFont;
    normalFont.m_FaceName = state->fontFace.empty() ? "Arial" : state->fontFace.c_str();
    normalFont.m_Height = RS_HEADER_FONT_SIZE;
    normalFont.m_Weight = FW_NORMAL;

    n_ACSIL::s_GraphicsFont boldFont = normalFont;
    boldFont.m_Weight = FW_BOLD;

    auto measureLine = [&](const std::vector<HeaderSegment>& line, std::vector<int>& widths, int& lineWidth, int& lineHeight) {
        widths.clear();
        widths.reserve(line.size());
        lineWidth = 0;
        lineHeight = 0;
        for (const HeaderSegment& segment : line)
        {
            n_ACSIL::s_GraphicsSize sz;
            const SCString text(segment.text.c_str());
            sc.Graphics.GetTextSizeWithFont(text, segment.bold ? boldFont : normalFont, sz);
            widths.push_back(sz.Width);
            lineWidth += sz.Width;
            if (sz.Height > lineHeight)
                lineHeight = sz.Height;
        }
    };

    std::vector<int> line1Widths;
    std::vector<int> line2Widths;
    int line1Width = 0;
    int line1Height = 0;
    int line2Width = 0;
    int line2Height = 0;

    measureLine(state->line1, line1Widths, line1Width, line1Height);
    if (!state->line2.empty())
        measureLine(state->line2, line2Widths, line2Width, line2Height);

    if (line1Height <= 0)
        line1Height = 14;
    if (!state->line2.empty() && line2Height <= 0)
        line2Height = line1Height;

    const int contentWidth = line1Width > line2Width ? line1Width : line2Width;
    const int contentHeight = state->line2.empty()
        ? line1Height
        : (line1Height + RS_HEADER_LINE_GAP + line2Height);

    const int boxLeft = sc.StudyRegionLeftCoordinate + RS_HEADER_OFFSET_X;
    const int boxTop = sc.StudyRegionTopCoordinate + RS_HEADER_OFFSET_Y;

    n_ACSIL::s_GraphicsRectangle boxRect;
    boxRect.Left = boxLeft;
    boxRect.Top = boxTop;
    boxRect.Right = boxLeft + RS_HEADER_PAD_X * 2 + contentWidth;
    boxRect.Bottom = boxTop + RS_HEADER_PAD_Y * 2 + contentHeight;

    n_ACSIL::s_GraphicsColor bgColor;
    bgColor.SetRGB(16, 20, 26);
    sc.Graphics.FillRectangleWithColor(boxRect, bgColor);

    sc.Graphics.SetBackgroundMode(TRANSPARENT);
    sc.Graphics.SetTextAlign(TA_LEFT | TA_TOP | TA_NOUPDATECP);

    auto paintLine = [&](const std::vector<HeaderSegment>& line, const std::vector<int>& widths, int startX, int y) {
        int cursorX = startX;
        for (size_t i = 0; i < line.size(); ++i)
        {
            const HeaderSegment& segment = line[i];
            n_ACSIL::s_GraphicsColor textColor;
            textColor.SetColorValue(segment.color);
            sc.Graphics.SetTextFont(segment.bold ? boldFont : normalFont);
            sc.Graphics.SetTextColor(textColor);
            sc.Graphics.DrawTextAt(SCString(segment.text.c_str()), cursorX, y);
            cursorX += widths[i];
        }
    };

    const int textLeft = boxLeft + RS_HEADER_PAD_X;
    const int line1Top = boxTop + RS_HEADER_PAD_Y;
    paintLine(state->line1, line1Widths, textLeft, line1Top);

    if (!state->line2.empty())
    {
        const int line2Top = line1Top + line1Height + RS_HEADER_LINE_GAP;
        paintLine(state->line2, line2Widths, textLeft, line2Top);
    }

    if (sc.Graphics.ResetTextFont != nullptr)
        sc.Graphics.ResetTextFont();
    if (sc.Graphics.ResetTextColor != nullptr)
        sc.Graphics.ResetTextColor();
    if (sc.Graphics.ResetBackgroundMode != nullptr)
        sc.Graphics.ResetBackgroundMode();
    if (sc.Graphics.ResetTextAlign != nullptr)
        sc.Graphics.ResetTextAlign();
}

StatsHeaderState* GetStatsHeaderState(SCStudyInterfaceRef sc, bool createIfMissing)
{
    StatsHeaderState* state = reinterpret_cast<StatsHeaderState*>(sc.GetPersistentPointer(RS_STATS_HEADER_PTR_KEY));
    if (state == nullptr && createIfMissing)
    {
        state = new StatsHeaderState();
        sc.SetPersistentPointer(RS_STATS_HEADER_PTR_KEY, state);
    }
    return state;
}

void FreeStatsHeaderState(SCStudyInterfaceRef sc)
{
    StatsHeaderState* state = reinterpret_cast<StatsHeaderState*>(sc.GetPersistentPointer(RS_STATS_HEADER_PTR_KEY));
    if (state != nullptr)
    {
        delete state;
        sc.SetPersistentPointer(RS_STATS_HEADER_PTR_KEY, nullptr);
    }
    sc.p_GDIFunction = nullptr;
}

std::string FindFeedSourceState(const std::vector<std::string>& rows)
{
    for (const std::string& row : rows)
    {
        const std::vector<std::string> fields = SplitRow(row);
        if (fields.size() >= 2 && Upper(fields[0]) == "STATE")
            return fields[1];
    }
    return "unknown";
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
    tool.BeginValue = y;
    tool.BeginDateTime = x;
    tool.UseRelativeVerticalValues = 1;
    tool.Color = color;
    tool.FontSize = fontSize;
    tool.Text = text;
    sc.UseTool(tool);
}

void DrawStatus(SCStudyInterfaceRef sc, const char* text, COLORREF color)
{
    DrawStationaryText(sc, RS_STATUS_LINE, text, color, 5, 5, 10);
}

void DrawStats(SCStudyInterfaceRef sc, bool show, const char* symbol, bool stale, const DisplayColors& colors)
{
    // Remove the plain-text header; the fallback below redraws it when needed.
    sc.DeleteACSChartDrawing(sc.ChartNumber, TOOL_DELETE_CHARTDRAWING, RS_STATS_LINE);

    if (!show)
    {
        StatsHeaderState* state = GetStatsHeaderState(sc, false);
        if (state != nullptr)
        {
            state->visible = false;
            state->line1.clear();
            state->line2.clear();
        }
        sc.p_GDIFunction = nullptr;
        return;
    }

    StatsHeaderState* state = GetStatsHeaderState(sc, false);
    if (state == nullptr || state->stats.Empty())
    {
        if (state != nullptr)
        {
            state->visible = false;
            state->line1.clear();
            state->line2.clear();
        }
        sc.p_GDIFunction = nullptr;
        return;
    }

    const SCString chartFont = sc.GetChartTextFontFaceName();
    state->fontFace = chartFont.GetLength() > 0 ? chartFont.GetChars() : "Arial";
    BuildStatsHeaderLines(*state, symbol, stale, colors);
    sc.p_GDIFunction = state->visible ? DrawStatsHeaderGDI : nullptr;

    // Fallback: if Sierra Chart has not run the paint callback for several
    // study calls, show the header as plain stationary text so it never vanishes.
    if (state->visible && state->studyCallsWithoutPaint < 1000)
        ++state->studyCallsWithoutPaint;
    if (state->visible && state->studyCallsWithoutPaint > RS_HEADER_PAINT_GRACE_CALLS)
    {
        std::string text;
        for (const HeaderSegment& segment : state->line1)
            text += segment.text;
        if (!state->line2.empty())
        {
            text += "\n";
            for (const HeaderSegment& segment : state->line2)
                text += segment.text;
        }
        DrawStationaryText(sc, RS_STATS_LINE, text.c_str(), RGB(255, 255, 255), 5, 92, 10);
    }
}

std::string StatsHeaderDebug(SCStudyInterfaceRef sc)
{
    const StatsHeaderState* state = reinterpret_cast<const StatsHeaderState*>(sc.GetPersistentPointer(RS_STATS_HEADER_PTR_KEY));
    if (state == nullptr)
        return "hdr=none";
    char buffer[128] = {};
    std::snprintf(buffer, sizeof(buffer), "hdr=%s stats=%s paints=%d path=%d waiting=%d",
        state->visible ? "on" : "off",
        state->stats.Empty() ? "empty" : "ok",
        state->paintCalls,
        state->paintPath,
        state->studyCallsWithoutPaint);
    return buffer;
}

void DrawDebug(SCStudyInterfaceRef sc, const char* text, bool show)
{
    if (!show)
    {
        sc.DeleteACSChartDrawing(sc.ChartNumber, TOOL_DELETE_CHARTDRAWING, RS_DEBUG_LINE);
        return;
    }
    DrawStationaryText(sc, RS_DEBUG_LINE, text, RGB(179, 229, 252), 5, 10, 9);
}

bool IsZone(const std::string& kind)
{
    return kind == "zone" || kind == "zone-bull" || kind == "zone-bear";
}

COLORREF LevelColor(const RsLevel& level, const DisplayColors& colors)
{
    if (level.kind == "dd-band")
        return colors.dd;
    if (level.kind == "hp")
        return colors.hp;
    if (level.kind == "mhp")
        return colors.mhp;
    if (level.kind == "open-close")
        return colors.openClose;
    if (level.kind == "reference")
        return colors.reference;
    if (level.kind == "yellow-line")
        return colors.yellowLine;
    if (level.kind == "red-line")
        return colors.redLine;
    if (level.kind == "cat")
        return colors.cat;
    if (level.kind == "zone-bull")
        return colors.bullZone;
    if (level.kind == "zone-bear")
        return colors.bearZone;
    return colors.other;
}

int ZoneBoundarySide(const std::string& name)
{
    const std::string upper = Upper(name);
    if (upper.find("TOP") != std::string::npos || upper.find("UPPER") != std::string::npos || upper.find("BZT") != std::string::npos || upper.find("BRZT") != std::string::npos)
        return 1;
    if (upper.find("BOTTOM") != std::string::npos || upper.find("LOWER") != std::string::npos || upper.find("BZB") != std::string::npos || upper.find("BRZB") != std::string::npos)
        return -1;
    return 0;
}

int LabelDirection(const RsLevel& level)
{
    const std::string upper = Upper(level.name);
    if (upper.find("LOWER") != std::string::npos || upper.find("BZB") != std::string::npos || upper.find("BRZB") != std::string::npos)
        return -1;
    if (upper.find("UPPER") != std::string::npos || upper.find("BZT") != std::string::npos || upper.find("BRZT") != std::string::npos)
        return 1;
    if (level.kind == "mhp" || level.kind == "zone-bull" || level.kind == "dd-band")
        return -1;
    return 1;
}

bool IsHalfGap(const RsLevel& level)
{
    const std::string upper = Upper(level.name);
    const std::string compact = CompactUpper(level.name);
    return compact == "MIDGAP" || compact == "HALFGAP" || compact == "HG" || upper.find("HALF GAP") != std::string::npos;
}

std::string DisplayLabel(const RsLevel& level)
{
    if (level.kind == "zone-bull")
        return ZoneBoundarySide(level.name) > 0 ? "" : "Bull Zone";
    if (level.kind == "zone-bear")
        return ZoneBoundarySide(level.name) < 0 ? "" : "Bear Zone";

    const std::string upper = Upper(level.name);
    if (upper.find("PREVDAYCLOSE") != std::string::npos || upper.find("PREV DAY CLOSE") != std::string::npos)
        return "Prev Close";
    if (IsHalfGap(level))
        return "Half Gap";
    if (upper.find("LASTOPEN") != std::string::npos || (upper.find("OPEN") != std::string::npos && upper.find("CLOSE") == std::string::npos))
        return "Open";
    if (upper.find("CLOSE") != std::string::npos)
        return "Close";
    if (upper.find("OVNMHP") != std::string::npos)
        return "OVNMHP";
    if (upper.find("OVNHP") != std::string::npos)
        return "OVNHP";
    if (upper.find("DYN MHP") != std::string::npos || upper.find("DYNAMIC MHP") != std::string::npos)
        return "Dyn MHP";
    if (upper.find("DYN HP") != std::string::npos || upper.find("DYNAMIC HP") != std::string::npos)
        return "Dyn HP";
    if (level.kind == "mhp" || upper.find("MAN_MHP") != std::string::npos || upper.find(" MHP") != std::string::npos)
        return "MHP";
    if (level.kind == "hp" || upper.find("MAN_HP") != std::string::npos || upper.find(" HP") != std::string::npos)
        return "HP";
    if (level.kind == "dd-band" || upper.find("DD") != std::string::npos)
        return "DD";
    if (level.kind == "cat" || upper.find("CAT") != std::string::npos)
        return "CAT";
    if (level.kind == "yellow-line" || upper.find("YELLOW LINE") != std::string::npos || upper == "YL")
        return "Yellow Line";
    if (level.kind == "red-line" || upper.find("RED LINE") != std::string::npos || upper == "RL")
        return "Red Line";

    std::string cleaned = level.name;
    cleaned = ReplaceAll(cleaned, "horizontal_line", "");
    cleaned = ReplaceAll(cleaned, "horizontal_ray", "");
    cleaned = ReplaceAll(cleaned, "horizontal", "");
    cleaned = ReplaceAll(cleaned, "Liquidity Map", "");
    cleaned = ReplaceAll(cleaned, "liq-map-history", "");
    cleaned = ReplaceAll(cleaned, "text", "");
    cleaned = ReplaceAll(cleaned, ":", " ");
    cleaned = Trim(cleaned);
    return cleaned.empty() ? "Level" : cleaned;
}

struct LabelCandidate
{
    std::string name;
    double price = 0.0;
    COLORREF color = RGB(158, 158, 158);
    int priority = 0;
    int direction = 1;
    int sourceIndex = 0;
};

struct StackedLabel
{
    std::string text;
    double desiredPrice = 0.0;
    double placedPrice = 0.0;
    COLORREF color = RGB(158, 158, 158);
};

// Label merge priority (higher value wins color and appears first when levels share a price):
// MHP > HP > DD > Open/Close > Red Line > Yellow Line > CAT > Reference > Other > Zones.
// MHP outranks HP because it is the stronger pivot when both sit at the same price.
int LabelPriority(const RsLevel& level)
{
    if (level.kind == "mhp")
        return 100;
    if (level.kind == "hp")
        return 95;
    if (level.kind == "dd-band")
        return 90;
    if (level.kind == "open-close")
        return 80;
    if (level.kind == "red-line")
        return 70;
    if (level.kind == "yellow-line")
        return 65;
    if (level.kind == "cat")
        return 60;
    if (level.kind == "reference")
        return 50;
    if (IsZone(level.kind))
        return 10;
    return 40;
}

std::string FormatLabelPrice(double price)
{
    char buffer[32] = {};
    std::snprintf(buffer, sizeof(buffer), "%.2f", price);
    return std::string(buffer);
}

std::vector<StackedLabel> MergeSamePriceLabels(
    const std::vector<RsLevel>& levels,
    double tick,
    int labelOffsetTicks,
    const DisplayColors& colors)
{
    std::vector<LabelCandidate> candidates;
    candidates.reserve(levels.size());
    for (int i = 0; i < static_cast<int>(levels.size()); ++i)
    {
        const std::string displayLabel = DisplayLabel(levels[i]);
        if (displayLabel.empty())
            continue;

        LabelCandidate candidate;
        candidate.name = displayLabel;
        candidate.price = levels[i].price;
        candidate.color = LevelColor(levels[i], colors);
        candidate.priority = LabelPriority(levels[i]);
        candidate.direction = LabelDirection(levels[i]);
        candidate.sourceIndex = i;
        candidates.push_back(candidate);
    }

    std::sort(candidates.begin(), candidates.end(), [](const LabelCandidate& a, const LabelCandidate& b) {
        if (a.price != b.price)
            return a.price < b.price;
        if (a.priority != b.priority)
            return a.priority > b.priority;
        return a.sourceIndex < b.sourceIndex;
    });

    const double safeTick = SafeTick(tick);
    const double halfTick = safeTick * 0.5;
    const double baseOffset = safeTick * static_cast<double>(AtLeast(1, labelOffsetTicks));

    std::vector<StackedLabel> merged;
    size_t index = 0;
    while (index < candidates.size())
    {
        size_t groupEnd = index + 1;
        while (groupEnd < candidates.size() &&
               std::fabs(candidates[groupEnd].price - candidates[index].price) <= halfTick)
        {
            ++groupEnd;
        }

        std::vector<const LabelCandidate*> group;
        group.reserve(groupEnd - index);
        for (size_t k = index; k < groupEnd; ++k)
            group.push_back(&candidates[k]);

        std::sort(group.begin(), group.end(), [](const LabelCandidate* a, const LabelCandidate* b) {
            if (a->priority != b->priority)
                return a->priority > b->priority;
            return a->sourceIndex < b->sourceIndex;
        });

        const LabelCandidate* primary = group[0];
        std::vector<std::string> names;
        for (const LabelCandidate* member : group)
        {
            if (!ContainsText(names, member->name))
                names.push_back(member->name);
        }

        std::string combinedName;
        for (size_t k = 0; k < names.size(); ++k)
        {
            if (k > 0)
                combinedName += " / ";
            combinedName += names[k];
        }

        StackedLabel label;
        label.text = combinedName + " " + FormatLabelPrice(primary->price);
        label.desiredPrice = primary->price + baseOffset * static_cast<double>(primary->direction);
        label.placedPrice = label.desiredPrice;
        label.color = primary->color;
        merged.push_back(label);

        index = groupEnd;
    }

    // Groups are built from price-sorted candidates, so merged is already sorted by ascending price.
    return merged;
}

// Nudges adjacent labels apart by at least minPriceGap while keeping each
// label as close as possible to its desired price and preserving ascending
// price sequence (Pool Adjacent Violators on shifted targets d_i - i*gap).
void StackLabelsByPrice(std::vector<StackedLabel>& labels, double minPriceGap)
{
    const size_t count = labels.size();
    if (count == 0)
        return;

    if (minPriceGap <= 0.0)
    {
        for (StackedLabel& label : labels)
            label.placedPrice = label.desiredPrice;
        return;
    }

    struct PoolBlock
    {
        size_t start = 0;
        size_t length = 0;
        double sum = 0.0;
        double mean() const { return sum / static_cast<double>(length); }
    };

    std::vector<PoolBlock> blocks;
    blocks.reserve(count);

    for (size_t i = 0; i < count; ++i)
    {
        const double shifted = labels[i].desiredPrice - static_cast<double>(i) * minPriceGap;
        PoolBlock block;
        block.start = i;
        block.length = 1;
        block.sum = shifted;
        blocks.push_back(block);

        while (blocks.size() >= 2)
        {
            PoolBlock& prev = blocks[blocks.size() - 2];
            const PoolBlock& curr = blocks[blocks.size() - 1];
            if (prev.mean() <= curr.mean())
                break;
            prev.length += curr.length;
            prev.sum += curr.sum;
            blocks.pop_back();
        }
    }

    for (const PoolBlock& block : blocks)
    {
        const double base = block.mean();
        for (size_t offset = 0; offset < block.length; ++offset)
        {
            const size_t idx = block.start + offset;
            labels[idx].placedPrice = base + static_cast<double>(idx) * minPriceGap;
        }
    }
}

double ChartPricePerPixel(SCStudyInterfaceRef sc, double referencePrice, double tick)
{
    const double safeTick = SafeTick(tick);
    double anchor = referencePrice;
    if (sc.ArraySize > 0 && sc.Close[sc.ArraySize - 1] > 0.0f)
        anchor = static_cast<double>(sc.Close[sc.ArraySize - 1]);

    const double spans[2] = { safeTick * 100.0, safeTick * 1000.0 };
    for (int i = 0; i < 2; ++i)
    {
        const double delta = spans[i];
        const int yLow = sc.RegionValueToYPixelCoordinate(static_cast<float>(anchor - delta), sc.GraphRegion);
        const int yHigh = sc.RegionValueToYPixelCoordinate(static_cast<float>(anchor + delta), sc.GraphRegion);
        const double pixelSpan = std::fabs(static_cast<double>(yLow - yHigh));
        if (pixelSpan >= 1.0)
            return (2.0 * delta) / pixelSpan;
    }

    return 0.0;
}

void DrawLabelTool(SCStudyInterfaceRef sc, int index, const char* text, double value, COLORREF color)
{
    s_UseTool labelTool;
    labelTool.Clear();
    labelTool.ChartNumber = sc.ChartNumber;
    labelTool.DrawingType = DRAWING_TEXT;
    labelTool.LineNumber = RS_LABEL_BASE + index;
    labelTool.AddMethod = UTAM_ADD_OR_ADJUST;
    labelTool.Region = sc.GraphRegion;
    labelTool.BeginDateTime = -2;
    labelTool.BeginValue = static_cast<float>(value);
    labelTool.Color = color;
    labelTool.FontSize = RS_LABEL_FONT_SIZE;
    labelTool.FontBold = 1;
    labelTool.TransparentLabelBackground = 1;
    DisableToolAutoLabels(labelTool);
    labelTool.Text = text;
    sc.UseTool(labelTool);
}

void DeleteUnusedLabels(SCStudyInterfaceRef sc, int usedLabelCount)
{
    for (int i = usedLabelCount; i < RS_MAX_LEVELS; ++i)
        sc.DeleteACSChartDrawing(sc.ChartNumber, TOOL_DELETE_CHARTDRAWING, RS_LABEL_BASE + i);
}

// Lines that share a price (within half a tick) all take the color of the
// highest-priority level there, so the stronger pivot is what shows on the chart
// regardless of which line is drawn last.
COLORREF SharedPriceLineColor(const std::vector<RsLevel>& levels, int index, double tick, const DisplayColors& colors)
{
    const double halfTick = SafeTick(tick) * 0.5;
    const RsLevel& level = levels[index];
    int bestIndex = index;
    for (int i = 0; i < static_cast<int>(levels.size()); ++i)
    {
        if (std::fabs(levels[i].price - level.price) > halfTick)
            continue;
        if (LabelPriority(levels[i]) > LabelPriority(levels[bestIndex]))
            bestIndex = i;
    }
    return LevelColor(levels[bestIndex], colors);
}

void DrawLevelLine(SCStudyInterfaceRef sc, const RsLevel& level, int index, int lineWidth, COLORREF color)
{
    const int lineNumber = RS_LINE_BASE + index;
    const int endIndex = AtLeast(0, sc.ArraySize - 1);

    s_UseTool lineTool;
    lineTool.Clear();
    lineTool.ChartNumber = sc.ChartNumber;
    lineTool.DrawingType = DRAWING_LINE;
    lineTool.LineNumber = lineNumber;
    lineTool.AddMethod = UTAM_ADD_OR_ADJUST;
    lineTool.Region = sc.GraphRegion;
    lineTool.BeginIndex = 0;
    lineTool.EndIndex = endIndex;
    lineTool.BeginValue = static_cast<float>(level.price);
    lineTool.EndValue = static_cast<float>(level.price);
    lineTool.Color = color;
    lineTool.LineWidth = static_cast<unsigned short>(lineWidth);
    lineTool.LineStyle = IsHalfGap(level) ? LINESTYLE_DASH : LINESTYLE_SOLID;
    // Behind price bars, so the stats header painted with the study sits on top.
    lineTool.DrawUnderneathMainGraph = 1;
    DisableToolAutoLabels(lineTool);
    sc.UseTool(lineTool);
}

void DrawLevelLabels(
    SCStudyInterfaceRef sc,
    const std::vector<RsLevel>& levels,
    bool showLabels,
    bool stackLabels,
    int labelOffsetTicks,
    double tick,
    double pricePerPixel,
    const DisplayColors& colors)
{
    if (!showLabels)
    {
        DeleteUnusedLabels(sc, 0);
        return;
    }

    if (!stackLabels)
    {
        for (int i = 0; i < static_cast<int>(levels.size()); ++i)
        {
            const std::string displayLabel = DisplayLabel(levels[i]);
            if (displayLabel.empty())
            {
                sc.DeleteACSChartDrawing(sc.ChartNumber, TOOL_DELETE_CHARTDRAWING, RS_LABEL_BASE + i);
                continue;
            }

            SCString label;
            label.Format("%s %.2f", displayLabel.c_str(), levels[i].price);
            const double labelOffset = tick * static_cast<double>(AtLeast(1, labelOffsetTicks)) * static_cast<double>(LabelDirection(levels[i]));
            DrawLabelTool(sc, i, label.GetChars(), levels[i].price + labelOffset, LevelColor(levels[i], colors));
        }
        DeleteUnusedLabels(sc, static_cast<int>(levels.size()));
        return;
    }

    std::vector<StackedLabel> stacked = MergeSamePriceLabels(levels, tick, labelOffsetTicks, colors);
    const double minPriceGap = pricePerPixel > 0.0 ? RS_LABEL_HEIGHT_PX * pricePerPixel : 0.0;
    StackLabelsByPrice(stacked, minPriceGap);

    const int labelCount = static_cast<int>(stacked.size());
    for (int i = 0; i < labelCount; ++i)
        DrawLabelTool(sc, i, stacked[i].text.c_str(), stacked[i].placedPrice, stacked[i].color);
    DeleteUnusedLabels(sc, labelCount);
}

void DrawZoneFill(SCStudyInterfaceRef sc, const RsLevel& first, const RsLevel& second, int index, int opacityPercent, const DisplayColors& colors)
{
    const double top = HigherPrice(first.price, second.price);
    const double bottom = LowerPrice(first.price, second.price);
    const COLORREF color = LevelColor(first, colors);
    const int endIndex = AtLeast(0, sc.ArraySize - 1);

    s_UseTool tool;
    tool.Clear();
    tool.ChartNumber = sc.ChartNumber;
    tool.DrawingType = DRAWING_RECTANGLEHIGHLIGHT;
    tool.LineNumber = RS_ZONE_BASE + index;
    tool.AddMethod = UTAM_ADD_OR_ADJUST;
    tool.Region = sc.GraphRegion;
    tool.BeginIndex = 0;
    tool.EndIndex = endIndex;
    tool.BeginValue = static_cast<float>(top);
    tool.EndValue = static_cast<float>(bottom);
    tool.Color = color;
    tool.SecondaryColor = color;
    tool.TransparencyLevel = 100 - ClampPercent(opacityPercent, 0, 50);
    tool.DrawUnderneathMainGraph = 1;
    sc.UseTool(tool);
}

struct ZonePair
{
    RsLevel top;
    RsLevel bottom;
    bool hasTop = false;
    bool hasBottom = false;
};

int DrawZoneFills(SCStudyInterfaceRef sc, const std::vector<RsLevel>& levels, bool showZoneFills, int opacityPercent, const DisplayColors& colors)
{
    if (!showZoneFills)
        return 0;

    int nextIndex = 0;
    ZonePair bull;
    ZonePair bear;
    ZonePair generic;

    for (const RsLevel& level : levels)
    {
        if (!IsZone(level.kind))
            continue;

        const int side = ZoneBoundarySide(level.name);
        if (side == 0)
            continue;

        ZonePair& pair = level.kind == "zone-bull" ? bull : (level.kind == "zone-bear" ? bear : generic);
        if (side > 0)
        {
            pair.top = level;
            pair.hasTop = true;
        }
        else
        {
            pair.bottom = level;
            pair.hasBottom = true;
        }
        if (pair.hasTop && pair.hasBottom && nextIndex < RS_MAX_LEVELS)
        {
            DrawZoneFill(sc, pair.top, pair.bottom, nextIndex++, opacityPercent, colors);
            pair.hasTop = false;
            pair.hasBottom = false;
        }
    }

    return nextIndex;
}

void DeleteUnusedDrawings(SCStudyInterfaceRef sc, int usedCount, int usedZoneCount)
{
    for (int i = usedCount; i < RS_MAX_LEVELS; ++i)
        sc.DeleteACSChartDrawing(sc.ChartNumber, TOOL_DELETE_CHARTDRAWING, RS_LINE_BASE + i);
    for (int i = usedZoneCount; i < RS_MAX_LEVELS; ++i)
        sc.DeleteACSChartDrawing(sc.ChartNumber, TOOL_DELETE_CHARTDRAWING, RS_ZONE_BASE + i);
}

SCString CleanBaseUrl(const char* input)
{
    std::string value(input ? input : "");
    while (!value.empty() && value[value.size() - 1] == '/')
        value.pop_back();
    return value.c_str();
}

void HideVarisSubgraphs(SCStudyInterfaceRef sc)
{
    for (int i = 0; i < SG_TOTAL_COUNT; ++i)
        sc.Subgraph[i].DrawStyle = DRAWSTYLE_IGNORE;
    for (int i = 0; i < sc.ArraySize; ++i)
    {
        for (int s = 0; s < SG_TOTAL_COUNT; ++s)
            sc.Subgraph[s][i] = 0.0f;
    }
}
}

SCSFExport scsf_RSLevels(SCStudyInterfaceRef sc)
{
    // Connection and symbol
    SCInputRef ServiceUrl = sc.Input[0];
    SCInputRef FollowChartSymbol = sc.Input[1];
    SCInputRef Symbol = sc.Input[2];
    SCInputRef RefreshMs = sc.Input[3];
    SCInputRef StaleSeconds = sc.Input[4];
    SCInputRef ShowStatus = sc.Input[5];

    // RS Levels display and colors
    SCInputRef ShowLabels = sc.Input[6];
    SCInputRef ShowZoneFills = sc.Input[7];
    SCInputRef ZoneFillOpacity = sc.Input[8];
    SCInputRef LabelOffsetTicks = sc.Input[9];
    SCInputRef LineWidth = sc.Input[10];
    SCInputRef DdColor = sc.Input[11];
    SCInputRef HpColor = sc.Input[12];
    SCInputRef MhpColor = sc.Input[13];
    SCInputRef OpenCloseColor = sc.Input[14];
    SCInputRef ReferenceColor = sc.Input[15];
    SCInputRef YellowLineColor = sc.Input[16];
    SCInputRef RedLineColor = sc.Input[17];
    SCInputRef CatColor = sc.Input[18];
    SCInputRef BullZoneColor = sc.Input[19];
    SCInputRef BearZoneColor = sc.Input[20];
    SCInputRef OtherColor = sc.Input[21];

    // VARIS Zones
    SCInputRef ShowVarisZones = sc.Input[22];
    SCInputRef UseApiRiskInterval = sc.Input[23];
    SCInputRef ManualRiskInterval = sc.Input[24];
    SCInputRef ResetHourEt = sc.Input[25];
    SCInputRef ShowVwap = sc.Input[26];
    SCInputRef VwapColor = sc.Input[27];
    SCInputRef VwapWidth = sc.Input[28];
    SCInputRef ShowLevel1Bands = sc.Input[29];
    SCInputRef Level1Multiplier = sc.Input[30];
    SCInputRef Level1BandColor = sc.Input[31];
    SCInputRef ShowLevel2Bands = sc.Input[32];
    SCInputRef Level2Multiplier = sc.Input[33];
    SCInputRef Level2BandColor = sc.Input[34];
    SCInputRef ShowLevel3Bands = sc.Input[35];
    SCInputRef Level3Multiplier = sc.Input[36];
    SCInputRef Level3BandColor = sc.Input[37];
    SCInputRef BandWidth = sc.Input[38];
    SCInputRef ShowVarisFills = sc.Input[39];
    SCInputRef VarisFillColor = sc.Input[40];
    SCInputRef VarisFillOpacity = sc.Input[41];

    // Diagnostics
    SCInputRef ShowDebugStatus = sc.Input[42];

    // Appended at the end to preserve saved input indices on existing charts
    SCInputRef StackOverlappingLabels = sc.Input[43];
    // Inverted on purpose: Sierra Chart gives a newly appended input 0 on
    // studies already on a chart, so 0 must mean "show".
    SCInputRef HideStatsHeader = sc.Input[44];

    SCSubgraphRef UpperFillTop = sc.Subgraph[SG_UPPER_FILL_TOP];
    SCSubgraphRef UpperFillBottom = sc.Subgraph[SG_UPPER_FILL_BOTTOM];
    SCSubgraphRef LowerFillTop = sc.Subgraph[SG_LOWER_FILL_TOP];
    SCSubgraphRef LowerFillBottom = sc.Subgraph[SG_LOWER_FILL_BOTTOM];
    SCSubgraphRef Vwap = sc.Subgraph[SG_VWAP];
    SCSubgraphRef UpperLevel1 = sc.Subgraph[SG_UPPER_L1];
    SCSubgraphRef LowerLevel1 = sc.Subgraph[SG_LOWER_L1];
    SCSubgraphRef UpperLevel2 = sc.Subgraph[SG_UPPER_L2];
    SCSubgraphRef LowerLevel2 = sc.Subgraph[SG_LOWER_L2];
    SCSubgraphRef UpperLevel3 = sc.Subgraph[SG_UPPER_L3];
    SCSubgraphRef LowerLevel3 = sc.Subgraph[SG_LOWER_L3];

    if (sc.SetDefaults)
    {
        sc.GraphName = "RS Levels";
        sc.StudyDescription = "Display-only RS Levels overlay and VARIS Zones from the local API. VARIS concept credited to IAmTheLiquidity2.";
        sc.AutoLoop = 0;
        sc.UpdateAlways = 1;
        sc.GraphRegion = 0;
        sc.GraphDrawType = GDT_CUSTOM;
        sc.DisplayStudyInputValues = 0;
        sc.DrawZeros = 0;

        ServiceUrl.Name = "Service URL";
        ServiceUrl.SetString("http://127.0.0.1:8765");

        FollowChartSymbol.Name = "Follow chart symbol";
        FollowChartSymbol.SetYesNo(1);

        Symbol.Name = "Symbol override (Auto, ES, MES, NQ, MNQ)";
        Symbol.SetString("Auto");

        RefreshMs.Name = "Refresh interval milliseconds";
        RefreshMs.SetInt(1000);
        RefreshMs.SetIntLimits(250, 60000);

        StaleSeconds.Name = "Local stale seconds";
        StaleSeconds.SetInt(82800);
        StaleSeconds.SetIntLimits(1, 86400);

        ShowStatus.Name = "Show status";
        ShowStatus.SetYesNo(1);

        ShowLabels.Name = "Show labels";
        ShowLabels.SetYesNo(1);

        ShowZoneFills.Name = "Show zone fills";
        ShowZoneFills.SetYesNo(1);

        ZoneFillOpacity.Name = "Zone fill opacity percent";
        ZoneFillOpacity.SetInt(12);
        ZoneFillOpacity.SetIntLimits(0, 50);

        LabelOffsetTicks.Name = "Label offset ticks";
        LabelOffsetTicks.SetInt(2);
        LabelOffsetTicks.SetIntLimits(1, 100);

        LineWidth.Name = "Line width";
        LineWidth.SetInt(1);
        LineWidth.SetIntLimits(1, 5);

        DdColor.Name = "DD band color";
        DdColor.SetColor(RGB(0, 188, 212));

        HpColor.Name = "HP color";
        HpColor.SetColor(RGB(41, 98, 255));

        MhpColor.Name = "MHP color";
        MhpColor.SetColor(RGB(255, 152, 0));

        OpenCloseColor.Name = "Open/close color";
        OpenCloseColor.SetColor(RGB(255, 255, 255));

        ReferenceColor.Name = "Reference color";
        ReferenceColor.SetColor(RGB(255, 235, 59));

        YellowLineColor.Name = "Yellow line color";
        YellowLineColor.SetColor(RGB(255, 235, 59));

        RedLineColor.Name = "Red line color";
        RedLineColor.SetColor(RGB(242, 54, 69));

        CatColor.Name = "CAT color";
        CatColor.SetColor(RGB(126, 87, 194));

        BullZoneColor.Name = "Bull zone color";
        BullZoneColor.SetColor(RGB(76, 175, 80));

        BearZoneColor.Name = "Bear zone color";
        BearZoneColor.SetColor(RGB(240, 98, 146));

        OtherColor.Name = "Other level color";
        OtherColor.SetColor(RGB(158, 158, 158));

        ShowVarisZones.Name = "Show VARIS Zones";
        ShowVarisZones.SetYesNo(1);

        UseApiRiskInterval.Name = "VARIS: Use captured RI when available";
        UseApiRiskInterval.SetYesNo(1);

        ManualRiskInterval.Name = "VARIS: Manual Risk Interval points";
        ManualRiskInterval.SetFloat(25.0f);
        ManualRiskInterval.SetFloatLimits(0.001f, 10000.0f);

        ResetHourEt.Name = "VARIS: Session reset hour ET";
        ResetHourEt.SetInt(18);
        ResetHourEt.SetIntLimits(0, 23);

        ShowVwap.Name = "VARIS: Show VWAP";
        ShowVwap.SetYesNo(1);

        VwapColor.Name = "VARIS: VWAP color";
        VwapColor.SetColor(RGB(255, 0, 0));

        VwapWidth.Name = "VARIS: VWAP line width";
        VwapWidth.SetInt(1);
        VwapWidth.SetIntLimits(1, 5);

        ShowLevel1Bands.Name = "VARIS: Show Level 1 RI bands";
        ShowLevel1Bands.SetYesNo(1);

        Level1Multiplier.Name = "VARIS: Level 1 RI multiplier";
        Level1Multiplier.SetFloat(0.5f);
        Level1Multiplier.SetFloatLimits(0.001f, 10000.0f);

        Level1BandColor.Name = "VARIS: Level 1 RI band color";
        Level1BandColor.SetColor(RGB(220, 220, 220));

        ShowLevel2Bands.Name = "VARIS: Show Level 2 RI bands";
        ShowLevel2Bands.SetYesNo(1);

        Level2Multiplier.Name = "VARIS: Level 2 RI multiplier";
        Level2Multiplier.SetFloat(1.0f);
        Level2Multiplier.SetFloatLimits(0.001f, 10000.0f);

        Level2BandColor.Name = "VARIS: Level 2 RI band color";
        Level2BandColor.SetColor(RGB(200, 200, 200));

        ShowLevel3Bands.Name = "VARIS: Show Level 3 RI bands";
        ShowLevel3Bands.SetYesNo(0);

        Level3Multiplier.Name = "VARIS: Level 3 RI multiplier";
        Level3Multiplier.SetFloat(2.0f);
        Level3Multiplier.SetFloatLimits(0.001f, 10000.0f);

        Level3BandColor.Name = "VARIS: Level 3 RI band color";
        Level3BandColor.SetColor(RGB(120, 120, 120));

        BandWidth.Name = "VARIS: Band line width";
        BandWidth.SetInt(1);
        BandWidth.SetIntLimits(1, 5);

        ShowVarisFills.Name = "VARIS: Show band fills (0.5 to 1 RI)";
        ShowVarisFills.SetYesNo(1);

        VarisFillColor.Name = "VARIS: Band fill color";
        VarisFillColor.SetColor(RGB(180, 180, 180));

        VarisFillOpacity.Name = "VARIS: Band fill opacity percent";
        VarisFillOpacity.SetInt(18);
        VarisFillOpacity.SetIntLimits(0, 80);

        ShowDebugStatus.Name = "Show debug status";
        ShowDebugStatus.SetYesNo(0);

        StackOverlappingLabels.Name = "Stack overlapping labels";
        StackOverlappingLabels.SetYesNo(1);

        HideStatsHeader.Name = "Hide stats header";
        HideStatsHeader.SetYesNo(0);

        // Fill-pair subgraphs must be named so Sierra Chart plots them.
        UpperFillTop.Name = "VARIS Upper Fill Top";
        UpperFillTop.DrawStyle = DRAWSTYLE_TRANSPARENT_FILL_TOP;
        UpperFillTop.PrimaryColor = RGB(180, 180, 180);

        UpperFillBottom.Name = "VARIS Upper Fill Bottom";
        UpperFillBottom.DrawStyle = DRAWSTYLE_TRANSPARENT_FILL_BOTTOM;
        UpperFillBottom.PrimaryColor = RGB(180, 180, 180);

        LowerFillTop.Name = "VARIS Lower Fill Top";
        LowerFillTop.DrawStyle = DRAWSTYLE_TRANSPARENT_FILL_TOP;
        LowerFillTop.PrimaryColor = RGB(180, 180, 180);

        LowerFillBottom.Name = "VARIS Lower Fill Bottom";
        LowerFillBottom.DrawStyle = DRAWSTYLE_TRANSPARENT_FILL_BOTTOM;
        LowerFillBottom.PrimaryColor = RGB(180, 180, 180);

        for (int i = SG_UPPER_FILL_TOP; i <= SG_LOWER_FILL_BOTTOM; ++i)
        {
            sc.Subgraph[i].DrawZeros = 0;
            sc.Subgraph[i].LineLabel = 0;
            sc.Subgraph[i].DisplayNameValueInDataLine = 0;
            sc.Subgraph[i].DisplayNameValueInWindowsFlags = 0;
        }

        Vwap.Name = "VWAP";
        Vwap.DrawStyle = DRAWSTYLE_LINE;
        Vwap.PrimaryColor = RGB(255, 0, 0);
        Vwap.LineWidth = 1;

        UpperLevel1.Name = "Upper Level 1 RI";
        UpperLevel1.DrawStyle = DRAWSTYLE_LINE;
        UpperLevel1.PrimaryColor = RGB(220, 220, 220);
        UpperLevel1.LineWidth = 1;

        LowerLevel1.Name = "Lower Level 1 RI";
        LowerLevel1.DrawStyle = DRAWSTYLE_LINE;
        LowerLevel1.PrimaryColor = RGB(220, 220, 220);
        LowerLevel1.LineWidth = 1;

        UpperLevel2.Name = "Upper Level 2 RI";
        UpperLevel2.DrawStyle = DRAWSTYLE_LINE;
        UpperLevel2.PrimaryColor = RGB(200, 200, 200);
        UpperLevel2.LineWidth = 1;

        LowerLevel2.Name = "Lower Level 2 RI";
        LowerLevel2.DrawStyle = DRAWSTYLE_LINE;
        LowerLevel2.PrimaryColor = RGB(200, 200, 200);
        LowerLevel2.LineWidth = 1;

        UpperLevel3.Name = "Upper Level 3 RI";
        UpperLevel3.DrawStyle = DRAWSTYLE_IGNORE;
        UpperLevel3.PrimaryColor = RGB(120, 120, 120);
        UpperLevel3.LineWidth = 1;

        LowerLevel3.Name = "Lower Level 3 RI";
        LowerLevel3.DrawStyle = DRAWSTYLE_IGNORE;
        LowerLevel3.PrimaryColor = RGB(120, 120, 120);
        LowerLevel3.LineWidth = 1;

        for (int i = SG_VWAP; i < SG_TOTAL_COUNT; ++i)
        {
            sc.Subgraph[i].DrawZeros = 0;
            sc.Subgraph[i].DisplayNameValueInDataLine = 0;
            sc.Subgraph[i].DisplayNameValueInWindowsFlags = 0;
        }

        return;
    }

    if (sc.LastCallToFunction)
    {
        FreeStatsHeaderState(sc);
        return;
    }

    int& requestState = sc.GetPersistentInt(1);
    int& lastRequestSeconds = sc.GetPersistentInt(2);
    int& lastFeedSeconds = sc.GetPersistentInt(3);
    int& lastLevelCount = sc.GetPersistentInt(4);
    // Persistent int 5 was a one-time symbol-input migration; leave the slot unused.
    int& lastLabelConfig = sc.GetPersistentInt(6);
    double& capturedRiskInterval = sc.GetPersistentDouble(1);
    double& lastLabelPricePerPixel = sc.GetPersistentDouble(2);
    double& lastReferencePrice = sc.GetPersistentDouble(3);
    SCString& sourceState = sc.GetPersistentSCString(1);
    // Persistent SCString 2 previously stored single-text stats; leave the slot unused.
    SCString& lastIssue = sc.GetPersistentSCString(3);
    SCString& lastResolvedSymbol = sc.GetPersistentSCString(4);
    SCString& lastRequestPath = sc.GetPersistentSCString(5);
    SCString& lastFeedDebug = sc.GetPersistentSCString(6);
    SCString& lastFeedBody = sc.GetPersistentSCString(7);

    const int nowSeconds = sc.CurrentSystemDateTime.GetTimeInSeconds();
    const int refreshSeconds = AtLeast(1, RefreshMs.GetInt() / 1000);
    const int staleSeconds = AtLeast(1, StaleSeconds.GetInt());
    const DisplayColors colors = {
        DdColor.GetColor(),
        HpColor.GetColor(),
        MhpColor.GetColor(),
        OpenCloseColor.GetColor(),
        ReferenceColor.GetColor(),
        YellowLineColor.GetColor(),
        RedLineColor.GetColor(),
        CatColor.GetColor(),
        BullZoneColor.GetColor(),
        BearZoneColor.GetColor(),
        OtherColor.GetColor()
    };

    SCString requestSymbol;
    ResolveStudySymbol(sc, Symbol.GetString(), FollowChartSymbol.GetYesNo() != 0, requestSymbol);

    const char* lastResolvedText = lastResolvedSymbol.GetChars();
    const char* requestSymbolText = requestSymbol.GetChars();
    if (lastResolvedText == nullptr || requestSymbolText == nullptr || std::strcmp(lastResolvedText, requestSymbolText) != 0)
    {
        capturedRiskInterval = 0.0;
        lastLabelPricePerPixel = 0.0;
        lastReferencePrice = 0.0;
        lastFeedSeconds = 0;
        lastRequestSeconds = 0;
        lastLevelCount = 0;
        lastLabelConfig = -1;
        requestState = RS_REQUEST_NONE;
        sourceState = "unknown";
        lastIssue = "";
        lastRequestPath = "";
        lastFeedDebug = "";
        lastFeedBody = "";
        sc.HTTPResponse = "";
        if (StatsHeaderState* headerState = GetStatsHeaderState(sc, false))
        {
            headerState->stats.Clear();
            headerState->visible = false;
            headerState->line1.clear();
            headerState->line2.clear();
        }
        DeleteUnusedDrawings(sc, 0, 0);
        DeleteUnusedLabels(sc, 0);
        lastResolvedSymbol = requestSymbol;
    }

    if (lastRequestSeconds > 0 && nowSeconds < lastRequestSeconds)
    {
        requestState = RS_REQUEST_NONE;
        lastRequestSeconds = 0;
    }

    if (requestState == RS_REQUEST_NONE && (lastRequestSeconds == 0 || nowSeconds - lastRequestSeconds >= refreshSeconds))
    {
        const SCString baseUrl = CleanBaseUrl(ServiceUrl.GetString());
        SCString path;
        SCString url;
        path.Format("/sierra/%s", requestSymbol.GetChars());
        url.Format("%s%s", baseUrl.GetChars(), path.GetChars());

        sc.HTTPResponse = "";
        sc.MakeHTTPRequest(url);
        requestState = RS_REQUEST_FEED;
        lastRequestPath = path;
        lastFeedDebug.Format("feed pending %s", lastRequestPath.GetChars());
        lastRequestSeconds = nowSeconds;
    }

    if (requestState != RS_REQUEST_NONE && sc.HTTPResponse.GetLength() == 0 && nowSeconds - lastRequestSeconds >= RS_HTTP_TIMEOUT_SEC)
    {
        lastIssue = "HTTP timeout";
        lastFeedDebug.Format("feed timeout %s", lastRequestPath.GetChars());
        requestState = RS_REQUEST_NONE;
        sc.HTTPResponse = "";
    }

    const bool showLabels = ShowLabels.GetYesNo() != 0;
    const bool stackLabels = StackOverlappingLabels.GetYesNo() != 0;
    const int labelOffsetTicks = LabelOffsetTicks.GetInt();
    const int labelConfig = (showLabels ? 1 : 0) | (stackLabels ? 2 : 0) | (labelOffsetTicks << 2);
    const double tick = SafeTick(static_cast<double>(sc.TickSize));

    if (requestState == RS_REQUEST_FEED && sc.HTTPResponse.GetLength() > 0)
    {
        const int responseLength = sc.HTTPResponse.GetLength();
        lastFeedBody = sc.HTTPResponse;
        const std::vector<std::string> rows = SplitLines(sc.HTTPResponse);
        const int rawRowCount = static_cast<int>(rows.size());
        const std::string shape = ResponseShape(sc.HTTPResponse);

        sourceState = FindFeedSourceState(rows).c_str();

        const std::vector<RsLevel> levels = ParseLevelsRows(rows);
        const int zoneCount = DrawZoneFills(sc, levels, ShowZoneFills.GetYesNo() != 0, ZoneFillOpacity.GetInt(), colors);
        for (int i = 0; i < static_cast<int>(levels.size()); ++i)
            DrawLevelLine(sc, levels[i], i, LineWidth.GetInt(), SharedPriceLineColor(levels, i, tick, colors));
        DeleteUnusedDrawings(sc, static_cast<int>(levels.size()), zoneCount);

        const double referencePrice = levels.empty() ? 0.0 : levels[levels.size() / 2].price;
        const double pricePerPixel = (showLabels && stackLabels) ? ChartPricePerPixel(sc, referencePrice, tick) : 0.0;
        DrawLevelLabels(sc, levels, showLabels, stackLabels, labelOffsetTicks, tick, pricePerPixel, colors);
        lastReferencePrice = referencePrice;
        lastLabelPricePerPixel = pricePerPixel;
        lastLabelConfig = labelConfig;

        if (StatsHeaderState* headerState = GetStatsHeaderState(sc, true))
            headerState->stats = ParseStats(rows);

        const double nextRi = FindRiskInterval(rows);
        const bool hasRiskInterval = nextRi > 0.0;
        const std::string statKeys = StatKeySummary(rows);
        if (hasRiskInterval)
            capturedRiskInterval = nextRi;

        lastFeedSeconds = nowSeconds;
        lastLevelCount = static_cast<int>(levels.size());
        lastIssue = "";
        lastFeedDebug.Format(
            "feed %s len=%d rows=%d parsed=%d shape=%s state=%s stats=%s ri=%d parsedRi=%.2f",
            lastRequestPath.GetChars(),
            responseLength,
            rawRowCount,
            lastLevelCount,
            shape.c_str(),
            sourceState.GetChars(),
            statKeys.c_str(),
            hasRiskInterval ? 1 : 0,
            nextRi);
        requestState = RS_REQUEST_NONE;
        sc.HTTPResponse = "";
    }
    else if (lastFeedBody.GetLength() > 0)
    {
        const double currentPricePerPixel = (showLabels && stackLabels)
            ? ChartPricePerPixel(sc, lastReferencePrice, tick)
            : 0.0;
        const bool scaleValidityChanged = (currentPricePerPixel > 0.0) != (lastLabelPricePerPixel > 0.0);
        const bool scaleRatioChanged = currentPricePerPixel > 0.0 && lastLabelPricePerPixel > 0.0 &&
            std::fabs(currentPricePerPixel - lastLabelPricePerPixel) > lastLabelPricePerPixel * 0.01;
        const bool configChanged = labelConfig != lastLabelConfig;

        if (configChanged || (showLabels && stackLabels && (scaleValidityChanged || scaleRatioChanged)))
        {
            const std::vector<RsLevel> cachedLevels = ParseLevelsRows(SplitLines(lastFeedBody));
            DrawLevelLabels(sc, cachedLevels, showLabels, stackLabels, labelOffsetTicks, tick, currentPricePerPixel, colors);
            lastLabelPricePerPixel = currentPricePerPixel;
            lastLabelConfig = labelConfig;
        }
    }

    const bool varisEnabled = ShowVarisZones.GetYesNo() != 0;
    const bool apiEnabled = UseApiRiskInterval.GetYesNo() != 0;
    const bool hasCapturedRiskInterval = capturedRiskInterval > 0.0;
    const double riskInterval = apiEnabled
        ? PositiveOr(capturedRiskInterval, ManualRiskInterval.GetFloat())
        : ManualRiskInterval.GetFloat();

    if (!varisEnabled)
    {
        HideVarisSubgraphs(sc);
    }
    else
    {
        const double level1Risk = riskInterval * PositiveOr(Level1Multiplier.GetFloat(), 0.5);
        const double level2Risk = riskInterval * PositiveOr(Level2Multiplier.GetFloat(), 1.0);
        const double level3Risk = riskInterval * PositiveOr(Level3Multiplier.GetFloat(), 2.0);
        const int resetHour = ResetHourEt.GetInt();

        const bool showVwap = ShowVwap.GetYesNo() != 0;
        const bool showL1 = ShowLevel1Bands.GetYesNo() != 0;
        const bool showL2 = ShowLevel2Bands.GetYesNo() != 0;
        const bool showL3 = ShowLevel3Bands.GetYesNo() != 0;
        const bool fillsActive = ShowVarisFills.GetYesNo() != 0 && riskInterval > 0.0;

        const COLORREF fillColor = VarisFillColor.GetColor();
        UpperFillTop.DrawStyle = fillsActive ? DRAWSTYLE_TRANSPARENT_FILL_TOP : DRAWSTYLE_IGNORE;
        UpperFillBottom.DrawStyle = fillsActive ? DRAWSTYLE_TRANSPARENT_FILL_BOTTOM : DRAWSTYLE_IGNORE;
        LowerFillTop.DrawStyle = fillsActive ? DRAWSTYLE_TRANSPARENT_FILL_TOP : DRAWSTYLE_IGNORE;
        LowerFillBottom.DrawStyle = fillsActive ? DRAWSTYLE_TRANSPARENT_FILL_BOTTOM : DRAWSTYLE_IGNORE;
        UpperFillTop.PrimaryColor = fillColor;
        UpperFillBottom.PrimaryColor = fillColor;
        LowerFillTop.PrimaryColor = fillColor;
        LowerFillBottom.PrimaryColor = fillColor;

        if (fillsActive)
        {
            const int transparency = 100 - ClampPercent(VarisFillOpacity.GetInt(), 0, 80);
            sc.SetChartStudyTransparencyLevel(sc.ChartNumber, sc.StudyGraphInstanceID, transparency);
        }

        Vwap.DrawStyle = showVwap ? DRAWSTYLE_LINE : DRAWSTYLE_IGNORE;
        Vwap.PrimaryColor = VwapColor.GetColor();
        Vwap.LineWidth = static_cast<unsigned short>(VwapWidth.GetInt());

        const unsigned short bandLineWidth = static_cast<unsigned short>(BandWidth.GetInt());
        UpperLevel1.DrawStyle = showL1 ? DRAWSTYLE_LINE : DRAWSTYLE_IGNORE;
        LowerLevel1.DrawStyle = showL1 ? DRAWSTYLE_LINE : DRAWSTYLE_IGNORE;
        UpperLevel1.PrimaryColor = Level1BandColor.GetColor();
        LowerLevel1.PrimaryColor = Level1BandColor.GetColor();
        UpperLevel1.LineWidth = bandLineWidth;
        LowerLevel1.LineWidth = bandLineWidth;

        UpperLevel2.DrawStyle = showL2 ? DRAWSTYLE_LINE : DRAWSTYLE_IGNORE;
        LowerLevel2.DrawStyle = showL2 ? DRAWSTYLE_LINE : DRAWSTYLE_IGNORE;
        UpperLevel2.PrimaryColor = Level2BandColor.GetColor();
        LowerLevel2.PrimaryColor = Level2BandColor.GetColor();
        UpperLevel2.LineWidth = bandLineWidth;
        LowerLevel2.LineWidth = bandLineWidth;

        UpperLevel3.DrawStyle = showL3 ? DRAWSTYLE_LINE : DRAWSTYLE_IGNORE;
        LowerLevel3.DrawStyle = showL3 ? DRAWSTYLE_LINE : DRAWSTYLE_IGNORE;
        UpperLevel3.PrimaryColor = Level3BandColor.GetColor();
        LowerLevel3.PrimaryColor = Level3BandColor.GetColor();
        UpperLevel3.LineWidth = bandLineWidth;
        LowerLevel3.LineWidth = bandLineWidth;

        // VWAP resets when a bar starts a new trading session, judged in New York time so
        // the reset hour means ET whatever time zone the chart uses. The chart-to-ET offset
        // is looked up once per chart calendar day rather than for every bar.
        double cumulativeTpv = 0.0;
        double cumulativeVolume = 0.0;
        int previousSessionKey = 0;
        int offsetChartDay = -1;
        double newYorkOffsetDays = 0.0;
        for (int i = 0; i < sc.ArraySize; ++i)
        {
            const SCDateTime dateTime = sc.BaseDateTimeIn[i];
            const double chartDays = dateTime.GetAsDouble();
            const int chartDay = static_cast<int>(std::floor(chartDays));
            if (chartDay != offsetChartDay)
            {
                const SCDateTime newYorkTime = sc.ConvertDateTimeFromChartTimeZone(dateTime, TIMEZONE_NEW_YORK);
                newYorkOffsetDays = newYorkTime.GetAsDouble() - chartDays;
                offsetChartDay = chartDay;
            }
            const int sessionKey = SessionDayKey(chartDays + newYorkOffsetDays, resetHour);
            const bool reset = i == 0 || sessionKey != previousSessionKey;
            previousSessionKey = sessionKey;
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
            if (value <= 0.0)
            {
                for (int s = 0; s < SG_TOTAL_COUNT; ++s)
                    sc.Subgraph[s][i] = 0.0f;
                continue;
            }

            const double u1 = value + level1Risk;
            const double l1 = value - level1Risk;
            const double u2 = value + level2Risk;
            const double l2 = value - level2Risk;
            const double u3 = value + level3Risk;
            const double l3 = value - level3Risk;

            Vwap[i] = showVwap ? static_cast<float>(value) : 0.0f;
            UpperLevel1[i] = showL1 ? static_cast<float>(u1) : 0.0f;
            LowerLevel1[i] = showL1 ? static_cast<float>(l1) : 0.0f;
            UpperLevel2[i] = showL2 ? static_cast<float>(u2) : 0.0f;
            LowerLevel2[i] = showL2 ? static_cast<float>(l2) : 0.0f;
            UpperLevel3[i] = showL3 ? static_cast<float>(u3) : 0.0f;
            LowerLevel3[i] = showL3 ? static_cast<float>(l3) : 0.0f;

            // Shade only between +Level1..+Level2 and -Level1..-Level2; the inner region around VWAP stays open.
            if (fillsActive)
            {
                UpperFillTop[i] = static_cast<float>(HigherPrice(u1, u2));
                UpperFillBottom[i] = static_cast<float>(LowerPrice(u1, u2));
                LowerFillTop[i] = static_cast<float>(HigherPrice(l1, l2));
                LowerFillBottom[i] = static_cast<float>(LowerPrice(l1, l2));
            }
            else
            {
                UpperFillTop[i] = 0.0f;
                UpperFillBottom[i] = 0.0f;
                LowerFillTop[i] = 0.0f;
                LowerFillBottom[i] = 0.0f;
            }
        }
    }

    const bool isFeedStale = lastFeedSeconds > 0 &&
        (lastIssue.GetLength() > 0 ||
         ElapsedSecondsOfDay(lastFeedSeconds, nowSeconds) > staleSeconds ||
         sourceState == "stale");

    if (ShowStatus.GetYesNo() != 0)
    {
        const std::string displaySym = DisplaySymbol(requestSymbol.GetChars());
        COLORREF statusColor = RGB(160, 160, 160);
        SCString statusText;
        if (lastFeedSeconds == 0)
        {
            if (lastIssue.GetLength())
            {
                statusText.Format("RS Levels issue (%s)", lastIssue.GetChars());
                statusColor = RGB(242, 54, 69);
            }
            else
            {
                statusText.Format("RS Levels waiting (%s)", displaySym.c_str());
            }
        }
        else if (lastIssue.GetLength())
        {
            statusText.Format("RS Levels issue (%s, %d rows)", lastIssue.GetChars(), lastLevelCount);
            statusColor = RGB(242, 54, 69);
        }
        else if (ElapsedSecondsOfDay(lastFeedSeconds, nowSeconds) > staleSeconds || sourceState == "stale")
        {
            if (varisEnabled)
                statusText.Format("RS Levels stale (%s, %d rows, RI %.2f)", sourceState.GetChars(), lastLevelCount, riskInterval);
            else
                statusText.Format("RS Levels stale (%s, %d rows)", sourceState.GetChars(), lastLevelCount);
            statusColor = RGB(255, 152, 0);
        }
        else if (varisEnabled)
        {
            if (apiEnabled && !hasCapturedRiskInterval)
            {
                statusColor = RGB(255, 152, 0);
                statusText.Format("RS Levels live %s (%d rows, manual RI %.2f, API RI missing)", displaySym.c_str(), lastLevelCount, riskInterval);
            }
            else if (!apiEnabled)
            {
                statusColor = RGB(76, 175, 80);
                statusText.Format("RS Levels live %s (%d rows, manual RI %.2f)", displaySym.c_str(), lastLevelCount, riskInterval);
            }
            else
            {
                // Hide bottom-left status line while healthy live with API RI.
                statusText = "";
            }
        }
        else
        {
            // Hide bottom-left status line while healthy live.
            statusText = "";
        }
        DrawStatus(sc, statusText.GetChars(), statusColor);
    }
    else
    {
        sc.DeleteACSChartDrawing(sc.ChartNumber, TOOL_DELETE_CHARTDRAWING, RS_STATUS_LINE);
    }

    DrawStats(sc, HideStatsHeader.GetYesNo() == 0, requestSymbol.GetChars(), isFeedStale, colors);

    std::string debugLine;
    if (lastFeedDebug.GetLength())
        debugLine += lastFeedDebug.GetChars();
    if (!debugLine.empty())
        debugLine += " | ";
    debugLine += StatsHeaderDebug(sc);
    debugLine += " | build=";
    debugLine += RS_SIERRA_BUILD;
    DrawDebug(sc, debugLine.c_str(), ShowDebugStatus.GetYesNo() != 0);
}
