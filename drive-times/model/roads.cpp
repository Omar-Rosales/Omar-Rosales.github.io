// Drive times from where people live to every cancer center, or to the closest of many places, over the streets of OpenStreetMap.
//
//   roads <roads.osm.pbf, with the places of the nodes on the ways> <origins.csv> <centers.csv> <out.bin> [threads] [sets.txt or -]
//
// origins.csv and centers.csv have a title row and the columns lat,lon. out.bin gets two tables of numbers, origins x centers:
// seconds and meters as 32-bit floats, -1 where no road leads there.
//
// With sets.txt, the question is another one: which of many places is the closest. Each line of sets.txt is one set of places, as the
// numbers of their rows in centers.csv, counted from 0 and divided by spaces. A set can be the dialysis facilities that were open in one
// year. out.bin then gets three tables, sets x origins: seconds and meters as 32-bit floats and the row of the closest place as a 32-bit
// whole number, all -1 where no road leads to any place of the set. One search per set finds this, starting from all of its places at once.
//
// With sets.txt, or with - in its place for the table of all drives, three rules for islands hold as well. Without either, a trip begins
// on the closest street of a network with 1,000 points or more, however far that is, which is what the drive time finder for cancer
// centers was made with. The rules:
//   1. A network with 50 to 999 points is used too if one of the places to drive to is within 300 m of it. An island with a clinic of
//      its own is such a network.
//   2. A place whose own streets, within 3 km, belong to a network that is not used, and that is more than 10 km from a large network,
//      has no road. Otherwise its people would cross the water in a straight line.
//   3. The way to the first street is at most 25 km long.
// A street between two junctions is one edge. Long streets also get a point every 400 m, so that a trip can begin close to a house in the
// country. Speeds follow the posted limits, and the kind of street and how dense the streets are where there is none. The search is Dijkstra's, backwards from each center, so that one-way streets count in the direction of the trip.
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iostream>
#include <numeric>
#include <queue>
#include <sstream>
#include <string>
#include <thread>
#include <vector>

#include <osmium/handler.hpp>
#include <osmium/io/opl_input.hpp>
#include <osmium/io/pbf_input.hpp>
#include <osmium/visitor.hpp>

using std::string; using std::vector;
constexpr double R = 6371008.8, RAD = M_PI / 180, STEP = 400;
static double meters(double a, double b, double c, double d) {   // from latitude a, longitude b to c, d
    double x = std::sin((c - a) * RAD / 2), y = std::sin((d - b) * RAD / 2);
    return 2 * R * std::asin(std::sqrt(x * x + std::cos(a * RAD) * std::cos(c * RAD) * y * y));
}

// ---- speeds ----
// For every kind of street: miles per hour without a posted limit in the country, in towns and in cities, the part of the limit that
// people really drive there, with lights, stops and turns, and whether a trip can begin on it
struct Kind { const char* name; float speed[3], part[3]; bool enter; };
static const Kind KINDS[] = {
    {"motorway", {70, 65, 60}, {1, 1, .9f}, false}, {"motorway_link", {45, 40, 35}, {.9f, .85f, .8f}, false},
    {"trunk", {60, 50, 40}, {1, .9f, .75f}, true}, {"trunk_link", {40, 35, 30}, {.9f, .85f, .8f}, true},
    {"primary", {55, 45, 35}, {.95f, .8f, .65f}, true}, {"primary_link", {35, 30, 25}, {.9f, .8f, .65f}, true},
    {"secondary", {55, 40, 35}, {.95f, .8f, .65f}, true}, {"secondary_link", {35, 30, 25}, {.9f, .8f, .65f}, true},
    {"tertiary", {50, 35, 30}, {.95f, .8f, .65f}, true}, {"tertiary_link", {35, 30, 25}, {.9f, .8f, .65f}, true},
    {"unclassified", {40, 30, 25}, {.95f, .8f, .65f}, true}, {"residential", {30, 25, 25}, {.95f, .8f, .65f}, true},
    {"living_street", {10, 10, 10}, {1, 1, 1}, true}, {"ferry", {12, 12, 12}, {1, 1, 1}, false}};
constexpr int FERRY = 13; constexpr float BOARDING = 900;        // seconds for waiting and getting on a ferry
constexpr float TOWN = 5, CITY = 25;                             // junctions per square kilometer, counted over about 3 by 3 km

static int kind_of(const char* highway) {
    if (highway) for (int i = 0; i < FERRY; i++) if (!std::strcmp(KINDS[i].name, highway)) return i;
    return -1;
}
static float posted(const char* text) {   // the limit in miles per hour, or 0
    if (!text) return 0;
    char* end; double v = std::strtod(text, &end);
    if (end == text || v <= 0) return 0;
    while (*end == ' ') end++;
    if (!std::strncmp(end, "mph", 3)) return v <= 85 ? v : 0;
    return v / 1.609344 <= 85 ? v / 1.609344 : 0;      // without a unit it is in kilometers per hour
}
static bool is(const char* a, const char* b) { return a && !std::strcmp(a, b); }

struct Use { int kind; uint8_t limit = 0, most = 255; bool forward = true, backward = true; };
static bool use_of(const osmium::Way& way, Use& u) {
    const auto& t = way.tags();
    const char* access = t["motor_vehicle"] ? t["motor_vehicle"] : t["vehicle"] ? t["vehicle"] : t["access"];
    if (is(access, "no") || is(access, "private") || is(t["area"], "yes") || is(t["impassable"], "yes") || is(t["status"], "impassable")) return false;
    if (is(t["route"], "ferry") && !t["highway"]) { u.kind = FERRY; return is(access, "yes") || is(access, "designated") || is(t["motorcar"], "yes"); }
    u.kind = kind_of(t["highway"]);
    if (u.kind < 0) return false;
    u.limit = (uint8_t)posted(t["maxspeed"]);
    const char* s = t["surface"];
    if (is(s, "gravel") || is(s, "unpaved") || is(s, "compacted") || is(s, "fine_gravel")) u.most = 35;
    else if (is(s, "dirt") || is(s, "ground") || is(s, "sand") || is(s, "earth") || is(s, "grass") || is(s, "mud")) u.most = 20;
    const char* o = t["oneway"];
    if (is(o, "yes") || is(o, "1") || is(o, "true")) u.backward = false;
    else if (is(o, "-1") || is(o, "reverse")) u.forward = false;
    else if (is(o, "reversible") || is(o, "alternating")) return false;
    else if (!is(o, "no") && (is(t["junction"], "roundabout") || is(t["junction"], "circular") || u.kind < 2)) u.backward = false;
    return true;
}

// ---- the graph ----
struct Edge { uint64_t a, b; float meters; uint8_t kind, limit, most, ways; };   // ways: 1 forward, 2 backward, 4 the first piece of a ferry
struct Point { uint64_t id; float lat, lon; bool enter, junction; };
static vector<Edge> edges; static vector<Point> points;

struct Bits { vector<uint64_t> v; void set(uint64_t i) { if (i / 64 >= v.size()) v.resize(i / 64 + (1 << 22)); v[i / 64] |= 1ull << i % 64; } bool get(uint64_t i) const { return i / 64 < v.size() && v[i / 64] >> i % 64 & 1; } };
static Bits once, twice;

struct Count : osmium::handler::Handler {
    size_t ways = 0;
    void way(const osmium::Way& way) {
        Use u; if (!use_of(way, u) || way.nodes().size() < 2) return;
        ways++; size_t n = way.nodes().size(), i = 0;
        for (const auto& r : way.nodes()) { uint64_t id = r.positive_ref(); if (i == 0 || i == n - 1 || once.get(id)) twice.set(id); once.set(id); i++; }
    }
};
struct Build : osmium::handler::Handler {
    size_t lost = 0;
    void way(const osmium::Way& way) {
        Use u; if (!use_of(way, u) || way.nodes().size() < 2) return;
        double length = 0, la = 0, lo = 0; uint64_t from = 0; size_t n = way.nodes().size(), i = 0; bool begun = false;
        for (const auto& r : way.nodes()) {
            uint64_t id = r.positive_ref(); bool last = i++ == n - 1;
            if (!r.location().valid()) { lost++; continue; }
            double lat = r.location().lat(), lon = r.location().lon();
            if (from) length += meters(la, lo, lat, lon);
            la = lat; lo = lon;
            bool junction = twice.get(id);
            if (from && !last && !junction && (length < STEP || u.kind == FERRY)) continue;
            points.push_back({id, (float)lat, (float)lon, KINDS[u.kind].enter, junction});
            if (from && from != id) { edges.push_back({from, id, (float)length, (uint8_t)u.kind, u.limit, u.most, (uint8_t)(u.forward | u.backward << 1 | (u.kind == FERRY && !begun) << 2)}); begun = true; }
            from = id; length = 0;
        }
    }
};

static void read(const char* file, osmium::handler::Handler& h, bool count) {
    osmium::io::Reader reader{file, osmium::osm_entity_bits::way};
    if (count) osmium::apply(reader, static_cast<Count&>(h)); else osmium::apply(reader, static_cast<Build&>(h));
    reader.close();
}
static vector<std::pair<double, double>> table(const char* file) {
    std::ifstream in(file); string line; std::getline(in, line); vector<string> head; { std::stringstream s(line); string c; while (std::getline(s, c, ',')) head.push_back(c); }
    int a = -1, b = -1; for (size_t i = 0; i < head.size(); i++) { string h = head[i]; while (!h.empty() && (h.back() == '\r' || h.back() == '\n')) h.pop_back(); if (h == "lat") a = i; if (h == "lon") b = i; }
    vector<std::pair<double, double>> out; while (std::getline(in, line)) { std::stringstream s(line); string c; double la = 0, lo = 0; for (int i = 0; std::getline(s, c, ','); i++) { if (i == a) la = std::stod(c); if (i == b) lo = std::stod(c); } out.push_back({la, lo}); }
    return out;
}

int main(int argc, char** argv) {
    if (argc < 5) { std::cerr << "roads <roads.osm.pbf> <origins.csv> <centers.csv> <out.bin> [threads]\n"; return 1; }
    int threads = argc > 5 ? std::atoi(argv[5]) : 4;
    { Count c; read(argv[1], c, true); std::printf("%zu streets\n", c.ways); std::fflush(stdout); }
    { once.v = {}; Build b; read(argv[1], b, false); std::printf("%zu edges, %zu nodes without a place\n", edges.size(), b.lost); std::fflush(stdout); twice.v = {}; }
    // Number the points
    std::sort(points.begin(), points.end(), [](const Point& a, const Point& b) { return a.id < b.id; });
    size_t n = 0; for (size_t i = 0; i < points.size(); i++) { if (n && points[n - 1].id == points[i].id) points[n - 1].enter |= points[i].enter, points[n - 1].junction |= points[i].junction; else points[n++] = points[i]; }
    points.resize(n); points.shrink_to_fit();
    auto at = [&](uint64_t id) { return (uint32_t)(std::lower_bound(points.begin(), points.end(), id, [](const Point& p, uint64_t v) { return p.id < v; }) - points.begin()); };
    for (Edge& e : edges) { e.a = at(e.a); e.b = at(e.b); }
    std::printf("%zu points\n", n); std::fflush(stdout);
    // Which points hang together. Small islands of streets without a way out are not used.
    vector<uint32_t> top(n); std::iota(top.begin(), top.end(), 0);
    auto root = [&](uint32_t x) { while (top[x] != x) x = top[x] = top[top[x]]; return x; };
    for (const Edge& e : edges) { uint32_t a = root(e.a), b = root(e.b); if (a != b) top[std::max(a, b)] = std::min(a, b); }
    vector<uint32_t> size(n); for (size_t i = 0; i < n; i++) size[root(i)]++;
    { vector<uint32_t> s; for (uint32_t v : size) if (v >= 1000) s.push_back(v); std::sort(s.rbegin(), s.rend()); std::printf("%zu networks with 1,000 points or more, the largest:", s.size()); for (size_t i = 0; i < std::min<size_t>(8, s.size()); i++) std::printf(" %u", s[i]); std::puts(""); }
    // The edges backwards: for each point, where one can come from
    vector<uint32_t> first(n + 1); for (const Edge& e : edges) { if (e.ways & 1) first[e.b + 1]++; if (e.ways & 2) first[e.a + 1]++; }
    for (size_t i = 0; i < n; i++) first[i + 1] += first[i];
    // How dense the streets are around a point: 0 in the country, 1 in a town, 2 in a city
    auto cell = [](double lat, double lon) { return (int64_t)std::floor((lat + 90) * 100) * 40000 + (int64_t)std::floor((lon + 180) * 100); };
    vector<int64_t> crowd; for (const Point& p : points) if (p.junction) crowd.push_back(cell(p.lat, p.lon)); std::sort(crowd.begin(), crowd.end());
    vector<uint8_t> place(n); { std::atomic<size_t> k{0}; vector<std::thread> t; for (int w = 0; w < threads; w++) t.emplace_back([&] { for (size_t a; (a = k.fetch_add(100000)) < n;) for (size_t i = a; i < std::min(n, a + 100000); i++) {
        const Point& p = points[i]; int64_t c = cell(p.lat, p.lon); size_t sum = 0; for (int r = -1; r <= 1; r++) sum += std::lower_bound(crowd.begin(), crowd.end(), c + r * 40000 + 2) - std::lower_bound(crowd.begin(), crowd.end(), c + r * 40000 - 1);
        float dense = sum / (9 * 1.2364 * std::cos(p.lat * RAD)); place[i] = dense >= CITY ? 2 : dense >= TOWN ? 1 : 0; } }); for (auto& x : t) x.join(); } crowd = {};
    { size_t c[3] = {}; for (uint8_t p : place) c[p]++; std::printf("points in the country %zu, in towns %zu, in cities %zu\n", c[0], c[1], c[2]); }
    auto seconds_of = [&](const Edge& e) { const Kind& k = KINDS[e.kind]; int p = std::max(place[e.a], place[e.b]); float mph = std::min<float>((e.limit ? e.limit : k.speed[p]) * k.part[p], e.most); return e.meters / (mph * 0.44704f) + (e.ways & 4 ? BOARDING : 0); };
    struct Arc { uint32_t to; float seconds, meters; }; vector<Arc> arcs(first[n]); { vector<uint32_t> next(first.begin(), first.end() - 1); for (const Edge& e : edges) { float s = seconds_of(e); if (e.ways & 1) arcs[next[e.b]++] = {(uint32_t)e.a, s, e.meters}; if (e.ways & 2) arcs[next[e.a]++] = {(uint32_t)e.b, s, e.meters}; } }
    edges = {}; std::printf("%zu arcs\n", arcs.size()); std::fflush(stdout);
    // The closest points of a place, with a grid of 0.01 degrees
    using Grid = vector<std::pair<int64_t, uint32_t>>;
    Grid grid; for (uint32_t i = 0; i < n; i++) if (points[i].enter && size[root(i)] >= 1000) grid.push_back({cell(points[i].lat, points[i].lon), i}); std::sort(grid.begin(), grid.end());
    struct Near { uint32_t p; float m; };
    auto closest = [&](const Grid& g, double lat, double lon, size_t most, int rings) {
        vector<Near> out; for (int r = 1; r <= rings; r++) {
            out.clear(); for (int i = -r; i <= r; i++) for (int j = -r; j <= r; j++) { int64_t c = cell(lat, lon) + i * 40000 + j; for (auto k = std::lower_bound(g.begin(), g.end(), std::make_pair(c, 0u)); k != g.end() && k->first == c; ++k) out.push_back({k->second, (float)meters(lat, lon, points[k->second].lat, points[k->second].lon)}); }
            std::sort(out.begin(), out.end(), [](const Near& a, const Near& b) { return a.m < b.m; }); if (out.size() >= most && out[most - 1].m < r * 700) break;
        }
        if (out.size() > most) out.resize(most); return out;
    };
    auto near = [&](double lat, double lon, size_t most) { return closest(grid, lat, lon, most, 60); };
    auto from = table(argv[2]), to = table(argv[3]); size_t N = from.size(), M = to.size();
    // The rules for islands (see the top). local: the points of the networks with 50 to 999 points. lives: 1 for a point of such a
    // network if a place to drive to is on it.
    const bool islands = argc > 6; constexpr float OWN = 3000, AWAY = 10000, REACH = 25000, ON = 300;
    Grid local; vector<uint8_t> lives(islands ? n : 0);
    if (islands) {
        for (uint32_t i = 0; i < n; i++) { uint32_t s = size[root(i)]; if (points[i].enter && s >= 50 && s < 1000) local.push_back({cell(points[i].lat, points[i].lon), i}); }
        std::sort(local.begin(), local.end());
        vector<uint8_t> has(n); for (const auto& p : to) for (const Near& e : closest(local, p.first, p.second, 6, 1)) if (e.m <= ON) has[root(e.p)] = 1;
        size_t nets = 0; for (uint8_t h : has) nets += h; for (const auto& g : local) lives[g.second] = has[root(g.second)];
        std::printf("%zu small networks have a place to drive to and are used\n", nets);
    }
    std::atomic<size_t> alone{0};
    auto joins = [&](double lat, double lon, bool count) {
        vector<Near> big = near(lat, lon, 6); if (!islands) return big;
        while (!big.empty() && big.back().m > REACH) big.pop_back();
        vector<Near> own = closest(local, lat, lon, 6, 6); while (!own.empty() && own.back().m > OWN) own.pop_back();
        const bool cut = !own.empty() && (big.empty() || big[0].m > AWAY);      // its own streets lead to no large network, and none is near
        vector<Near> out; if (!cut) out = big; for (const Near& e : own) if (lives[e.p]) out.push_back(e);
        if (count && cut && out.empty()) alone++;
        return out;
    };
    vector<vector<Near>> starts(N); { std::atomic<size_t> k{0}; vector<std::thread> t; for (int w = 0; w < threads; w++) t.emplace_back([&] { for (size_t i; (i = k++) < N;) starts[i] = joins(from[i].first, from[i].second, true); }); for (auto& x : t) x.join(); }
    auto least = [](const vector<Near>& s) { float m = 1e9; for (const Near& e : s) m = std::min(m, e.m); return m; };
    { vector<float> d; for (auto& s : starts) d.push_back(least(s)); std::sort(d.begin(), d.end()); std::printf("places are %.0f m from a street in the middle, %.0f m at 99%%, %.0f m at most\n", d[N / 2], d[N * 99 / 100], d[N - 1]); std::fflush(stdout); }
    if (islands) { size_t none = 0; for (auto& s : starts) none += s.empty(); std::printf("%zu origins have no street to start from, %zu of them because their own streets lead nowhere\n", none, alone.load()); std::fflush(stdout); }
    constexpr float LAST = 1 / (20 * 0.44704f), BENT = 1.3f;       // the way to the street at 20 mph, a little longer than the straight line
    if (argc > 6 && string(argv[6]) != "-") {
        // The closest place of each set. The search starts from every place of the set at once and carries along which place a point belongs to.
        vector<vector<uint32_t>> sets; { std::ifstream in(argv[6]); string line; while (std::getline(in, line)) { std::stringstream s(line); vector<uint32_t> v; uint32_t x; while (s >> x) { if (x >= M) { std::cerr << "sets.txt names a row that centers.csv does not have\n"; return 1; } v.push_back(x); } sets.push_back(v); } }
        size_t S = sets.size();
        vector<vector<Near>> ends(M); { std::atomic<size_t> k{0}; vector<std::thread> t; for (int w = 0; w < threads; w++) t.emplace_back([&] { for (size_t j; (j = k++) < M;) ends[j] = joins(to[j].first, to[j].second, false); }); for (auto& x : t) x.join(); }
        { vector<float> d; for (auto& s : ends) d.push_back(least(s)); std::sort(d.begin(), d.end()); if (M) std::printf("the places to drive to are %.0f m from a street in the middle, %.0f m at 99%%, %.0f m at most\n", d[M / 2], d[M * 99 / 100], d[M - 1]); std::fflush(stdout); }
        vector<float> seconds(S * N, -1), length(S * N, -1); vector<int32_t> which(S * N, -1); std::atomic<size_t> k{0};
        auto work = [&] {
            vector<float> d(n), l(n); vector<uint32_t> own(n); using Item = std::pair<float, uint32_t>;
            for (size_t s; (s = k++) < S;) {
                std::fill(d.begin(), d.end(), INFINITY); std::priority_queue<Item, vector<Item>, std::greater<Item>> q;
                for (uint32_t j : sets[s]) for (const Near& e : ends[j]) { float t = e.m * BENT * LAST; if (t < d[e.p]) { d[e.p] = t; l[e.p] = e.m * BENT; own[e.p] = j; q.push({t, e.p}); } }
                size_t seen = 0; while (!q.empty()) { auto [t, p] = q.top(); q.pop(); if (t > d[p]) continue; seen++; for (uint32_t a = first[p]; a < first[p + 1]; a++) { const Arc& e = arcs[a]; float v = t + e.seconds; if (v < d[e.to]) { d[e.to] = v; l[e.to] = l[p] + e.meters; own[e.to] = own[p]; q.push({v, e.to}); } } }
                for (size_t i = 0; i < N; i++) { float best = INFINITY, far = -1; int32_t at = -1; for (const Near& b : starts[i]) { float v = d[b.p] + b.m * BENT * LAST; if (v < best) { best = v; far = l[b.p] + b.m * BENT; at = (int32_t)own[b.p]; } } if (best < INFINITY) { seconds[s * N + i] = best; length[s * N + i] = far; which[s * N + i] = at; } }
                std::printf("set %zu with %zu places: %zu points reached\n", s, sets[s].size(), seen); std::fflush(stdout);
            }
        };
        vector<std::thread> t; for (int w = 0; w < std::min<int>(threads, S); w++) t.emplace_back(work); for (auto& x : t) x.join();
        std::ofstream out(argv[4], std::ios::binary); out.write((char*)seconds.data(), seconds.size() * 4); out.write((char*)length.data(), length.size() * 4); out.write((char*)which.data(), which.size() * 4);
        std::printf("%zu sets x %zu origins, the closest of %zu places\n", S, N, M);
        return 0;
    }
    vector<float> seconds(N * M, -1), length(N * M, -1); std::atomic<size_t> k{0};
    auto work = [&] {
        vector<float> d(n), l(n); using Item = std::pair<float, uint32_t>;
        for (size_t j; (j = k++) < M;) {
            std::fill(d.begin(), d.end(), INFINITY); std::priority_queue<Item, vector<Item>, std::greater<Item>> q;
            for (const Near& s : joins(to[j].first, to[j].second, false)) { float t = s.m * BENT * LAST; if (t < d[s.p]) { d[s.p] = t; l[s.p] = s.m * BENT; q.push({t, s.p}); } }
            size_t seen = 0; while (!q.empty()) { auto [t, p] = q.top(); q.pop(); if (t > d[p]) continue; seen++; for (uint32_t a = first[p]; a < first[p + 1]; a++) { const Arc& e = arcs[a]; float v = t + e.seconds; if (v < d[e.to]) { d[e.to] = v; l[e.to] = l[p] + e.meters; q.push({v, e.to}); } } }
            for (size_t i = 0; i < N; i++) { float best = INFINITY, far = -1; for (const Near& s : starts[i]) { float v = d[s.p] + s.m * BENT * LAST; if (v < best) { best = v; far = l[s.p] + s.m * BENT; } } if (best < INFINITY) { seconds[i * M + j] = best; length[i * M + j] = far; } }
            std::printf("center %zu: %zu points reached\n", j, seen); std::fflush(stdout);
        }
    };
    vector<std::thread> t; for (int w = 0; w < std::min<int>(threads, M); w++) t.emplace_back(work); for (auto& x : t) x.join();
    std::ofstream out(argv[4], std::ios::binary); out.write((char*)seconds.data(), seconds.size() * 4); out.write((char*)length.data(), length.size() * 4);
    std::printf("%zu origins x %zu centers\n", N, M);
}
