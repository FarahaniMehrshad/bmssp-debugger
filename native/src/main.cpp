// bmssp-bench — native benchmark runner for the BMSSP Tracer.
//
//   bmssp-bench sweep  [options]   run a size sweep, write benchmark JSON
//   bmssp-bench parity [options]   one instance → ops + distances, for the
//                                  TS-vs-native parity test
//
// The JSON matches src/core/bench (format "bmssp-tracer/benchmark@1"), so the
// Benchmark screen can import it and run the same aggregation and trend fit.
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <iostream>
#include <map>
#include <optional>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

#include "algorithms.hpp"
#include "core.hpp"
#include "graph.hpp"

using namespace bmssp;

namespace {

// ── argument parsing ────────────────────────────────────────────────────────

class Args {
 public:
  Args(int argc, char** argv, int first) {
    for (int i = first; i < argc; ++i) {
      std::string key = argv[i];
      if (key.rfind("--", 0) != 0) throw std::invalid_argument("unexpected argument: " + key);
      key = key.substr(2);
      if (i + 1 >= argc) throw std::invalid_argument("missing value for --" + key);
      values_[key] = argv[++i];
    }
  }
  std::string str(const std::string& key, const std::string& fallback) const {
    const auto it = values_.find(key);
    used_.push_back(key);
    return it == values_.end() ? fallback : it->second;
  }
  double num(const std::string& key, double fallback) const {
    const auto it = values_.find(key);
    used_.push_back(key);
    return it == values_.end() ? fallback : std::stod(it->second);
  }
  bool has(const std::string& key) const { return values_.count(key) > 0; }
  void rejectUnknown() const {
    for (const auto& [key, value] : values_)
      if (std::find(used_.begin(), used_.end(), key) == used_.end())
        throw std::invalid_argument("unknown option --" + key);
  }

 private:
  std::map<std::string, std::string> values_;
  mutable std::vector<std::string> used_;
};

// ── JSON output ─────────────────────────────────────────────────────────────

std::string num(double x) {
  if (!std::isfinite(x)) return "null";
  if (x == std::floor(x) && std::fabs(x) < 9.0e15) {
    std::ostringstream out;
    out << static_cast<int64_t>(x);
    return out.str();
  }
  char buffer[32];
  std::snprintf(buffer, sizeof buffer, "%.17g", x);
  return buffer;
}

std::string opsJson(const OpCounts& o) {
  std::ostringstream out;
  out << "{\"relax\":" << o.relax << ",\"improve\":" << o.improve << ",\"compare\":" << o.compare
      << ",\"insert\":" << o.insert << ",\"extract\":" << o.extract << ",\"decreaseKey\":" << o.decreaseKey
      << ",\"scan\":" << o.scan << "}";
  return out.str();
}

std::string distJson(const std::vector<double>& dist) {
  std::string out = "[";
  for (std::size_t i = 0; i < dist.size(); ++i) {
    if (i) out += ',';
    out += num(dist[i]);
  }
  return out + "]";
}

// ── shared helpers ──────────────────────────────────────────────────────────

GenerationParams instanceParams(int32_t n, double density, uint32_t seed, int32_t wMin, int32_t wMax, double sparsity) {
  const int64_t m = std::max<int64_t>(n - 1, static_cast<int64_t>(std::round(density * n)));
  return {n, m, wMin, wMax, seed, sparsity, 0};
}

/// geometricSizes() from src/core/bench/params.ts.
std::vector<int32_t> geometricSizes(int64_t from, int64_t to, int perDoubling) {
  std::vector<int32_t> sizes;
  if (from < 2 || to < from || perDoubling < 1) return sizes;
  const auto steps = static_cast<int64_t>(std::round(std::log2(static_cast<double>(to) / from) * perDoubling));
  for (int64_t i = 0; i <= steps; ++i) {
    const auto n = static_cast<int32_t>(std::round(from * std::pow(2.0, static_cast<double>(i) / perDoubling)));
    if (sizes.empty() || sizes.back() != n) sizes.push_back(n);
  }
  return sizes;
}

double median(std::vector<double> values) {
  std::sort(values.begin(), values.end());
  const std::size_t mid = values.size() / 2;
  return values.size() % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
}

bool sameDistances(const std::vector<double>& a, const std::vector<double>& b) {
  if (a.size() != b.size()) return false;
  for (std::size_t i = 0; i < a.size(); ++i) {
    if (a[i] == b[i]) continue;
    if (!std::isfinite(a[i]) || !std::isfinite(b[i]) || std::fabs(a[i] - b[i]) > 1e-9) return false;
  }
  return true;
}

// ── parity ──────────────────────────────────────────────────────────────────

int runParity(const Args& args) {
  const auto n = static_cast<int32_t>(args.num("n", 64));
  const GenerationParams p{n,
                           static_cast<int64_t>(args.num("m", 3 * n)),
                           static_cast<int32_t>(args.num("weight-min", 1)),
                           static_cast<int32_t>(args.num("weight-max", 24)),
                           static_cast<uint32_t>(args.num("seed", 1)),
                           args.num("sparsity", 0.45),
                           0};
  const Params params{static_cast<int>(args.num("k", 2)), static_cast<int>(args.num("t", 1))};
  args.rejectUnknown();

  const Graph g = generateGraph(p);
  OpCounts dOps, bOps;
  const auto dDist = solveDijkstra(g, dOps);
  const auto bDist = solveBmssp(g, params, bOps);
  std::cout << "{\"m\":" << g.edgeCount() << ",\"dijkstra\":{\"ops\":" << opsJson(dOps) << ",\"dist\":" << distJson(dDist)
            << "},\"bmssp\":{\"ops\":" << opsJson(bOps) << ",\"dist\":" << distJson(bDist) << "}}\n";
  return 0;
}

// ── sweep ───────────────────────────────────────────────────────────────────

struct Series {
  std::string id;
  std::optional<Params> params;
};

struct Point {
  std::string series;
  int32_t n;
  std::size_t m;
  int seed;
  std::optional<Params> params;
  OpCounts ops;
  std::vector<double> samplesMs;
  bool correct;
};

std::string pointJson(const Point& p) {
  std::ostringstream out;
  out << "{\"series\":\"" << p.series << "\",\"n\":" << p.n << ",\"m\":" << p.m << ",\"seed\":" << p.seed << ",\"params\":";
  if (p.params) out << "{\"k\":" << p.params->k << ",\"t\":" << p.params->t << "}";
  else out << "null";
  out << ",\"ops\":" << opsJson(p.ops) << ",\"totalOps\":" << p.ops.total() << ",\"timeMs\":" << num(median(p.samplesMs))
      << ",\"samplesMs\":[";
  for (std::size_t i = 0; i < p.samplesMs.size(); ++i) out << (i ? "," : "") << num(p.samplesMs[i]);
  out << "],\"correct\":" << (p.correct ? "true" : "false") << "}";
  return out.str();
}

int runSweep(const Args& args) {
  std::vector<int32_t> sizes;
  if (args.has("sizes")) {
    std::stringstream list(args.str("sizes", ""));
    for (std::string item; std::getline(list, item, ',');) sizes.push_back(static_cast<int32_t>(std::stod(item)));
  } else {
    sizes = geometricSizes(static_cast<int64_t>(args.num("min", 1024)), static_cast<int64_t>(args.num("max", 1 << 20)),
                           static_cast<int>(args.num("per-doubling", 1)));
  }
  const double density = args.num("density", 3);
  const int seeds = static_cast<int>(args.num("seeds", 3));
  const int warmup = static_cast<int>(args.num("warmup", 1));
  const int repeats = std::max(1, static_cast<int>(args.num("repeats", 3)));
  const auto wMin = static_cast<int32_t>(args.num("weight-min", 1));
  const auto wMax = static_cast<int32_t>(args.num("weight-max", 24));
  const double sparsity = args.num("sparsity", 0.45);
  const auto bigThreshold = static_cast<int64_t>(args.num("big-threshold", 4194304));
  const std::string outPath = args.str("out", "bmssp-native-benchmark.json");
  std::optional<Params> fixed;
  if (args.has("fixed-k") || args.has("fixed-t"))
    fixed = Params{static_cast<int>(args.num("fixed-k", 3)), static_cast<int>(args.num("fixed-t", 2))};
  args.rejectUnknown();
  if (sizes.empty()) throw std::invalid_argument("no sizes to run");

  std::ostringstream config;
  config << "{\"engine\":\"native-cpp\",\"compiler\":\"GCC " << __VERSION__ << "\",\"sizes\":[";
  for (std::size_t i = 0; i < sizes.size(); ++i) config << (i ? "," : "") << sizes[i];
  config << "],\"density\":" << num(density) << ",\"seeds\":" << seeds << ",\"jitWarmup\":0,\"warmup\":" << warmup
         << ",\"repeats\":" << repeats << ",\"weightMin\":" << wMin << ",\"weightMax\":" << wMax
         << ",\"sparsity\":" << num(sparsity) << ",\"fixedParams\":";
  if (fixed) config << "{\"k\":" << fixed->k << ",\"t\":" << fixed->t << "}";
  else config << "null";
  config << ",\"bigThreshold\":" << bigThreshold << ",\"bigSizeSettings\":{\"seeds\":1,\"warmup\":0,\"repeats\":1}}";

  std::vector<Point> points;
  auto save = [&] {
    std::ofstream out(outPath, std::ios::trunc);
    out << "{\"format\":\"bmssp-tracer/benchmark@1\",\"config\":" << config.str() << ",\"points\":[\n";
    for (std::size_t i = 0; i < points.size(); ++i) out << (i ? ",\n" : "") << pointJson(points[i]);
    out << "\n]}\n";
  };

  using Clock = std::chrono::steady_clock;
  const auto started = Clock::now();
  int total = 0;
  for (int32_t n : sizes) total += n >= bigThreshold ? 1 : seeds;
  int index = 0;

  for (int32_t n : sizes) {
    const bool big = n >= bigThreshold;
    const int sizeSeeds = big ? 1 : seeds;
    const int sizeWarmup = big ? 0 : warmup;
    const int sizeRepeats = big ? 1 : repeats;
    std::vector<Series> series{{"dijkstra", std::nullopt}, {"bmssp", paperParameters(n)}};
    if (fixed) series.push_back({"bmssp-fixed", fixed});

    for (int seed = 1; seed <= sizeSeeds; ++seed) {
      ++index;
      std::cerr << "[" << index << "/" << total << "] n=" << n << " seed=" << seed << (big ? " (big: 1 run)" : "")
                << " ... generating" << std::flush;
      const Graph g = generateGraph(instanceParams(n, density, static_cast<uint32_t>(seed), wMin, wMax, sparsity));

      auto runOnce = [&](const Series& s, OpCounts& ops) {
        return s.params ? solveBmssp(g, *s.params, ops) : solveDijkstra(g, ops);
      };
      for (const Series& s : series)
        for (int w = 0; w < sizeWarmup; ++w) {
          OpCounts scratch;
          runOnce(s, scratch);
        }

      std::vector<std::vector<double>> samples(series.size());
      std::vector<OpCounts> counts(series.size());
      std::vector<std::vector<double>> distances(series.size());
      for (int r = 0; r < sizeRepeats; ++r) {
        for (std::size_t i = 0; i < series.size(); ++i) {
          OpCounts ops;
          const auto before = Clock::now();
          auto result = runOnce(series[i], ops);
          samples[i].push_back(std::chrono::duration<double, std::milli>(Clock::now() - before).count());
          if (r == 0) {
            counts[i] = ops;
            distances[i] = std::move(result);
          } else if (!(ops == counts[i])) {
            throw std::runtime_error(series[i].id + " op counts differ between repeats");
          }
        }
      }

      std::cerr << "\r[" << index << "/" << total << "] n=" << n << " seed=" << seed;
      for (std::size_t i = 0; i < series.size(); ++i) {
        const bool correct = sameDistances(distances[0], distances[i]);
        points.push_back({series[i].id, n, g.edgeCount(), seed, series[i].params, counts[i], samples[i], correct});
        std::cerr << "  " << series[i].id << " " << counts[i].total() << " ops " << num(std::round(median(samples[i])))
                  << " ms" << (correct ? "" : " WRONG");
      }
      std::cerr << "\n";
      save();
    }
  }
  const double elapsed = std::chrono::duration<double>(Clock::now() - started).count();
  std::cerr << "done in " << num(std::round(elapsed)) << " s -> " << outPath << "\n";
  return 0;
}

void usage() {
  std::cerr << "usage:\n"
               "  bmssp-bench sweep  [--min N --max N --per-doubling P | --sizes a,b,c] [--density D]\n"
               "                     [--seeds S --warmup W --repeats R] [--big-threshold N]\n"
               "                     [--weight-min A --weight-max B --sparsity S] [--fixed-k K --fixed-t T]\n"
               "                     [--out FILE]\n"
               "  bmssp-bench parity --n N [--m M --seed S --k K --t T --weight-min A --weight-max B --sparsity S]\n";
}

}  // namespace

int main(int argc, char** argv) {
  if (argc < 2) {
    usage();
    return 2;
  }
  try {
    const std::string mode = argv[1];
    const Args args(argc, argv, 2);
    if (mode == "sweep") return runSweep(args);
    if (mode == "parity") return runParity(args);
    usage();
    return 2;
  } catch (const std::exception& error) {
    std::cerr << "error: " << error.what() << "\n";
    return 1;
  }
}
