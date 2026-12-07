// One-off: time the native engine on a DIMACS .gr file.
#include <cstdlib>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

#include "src/fast_bmssp.hpp"
#include <charconv>
#include <string_view>
#include <type_traits>

namespace {

bmssp::Graph loadDimacs(const std::string& path) {
  std::ifstream in(path);
  if (!in) throw std::runtime_error("cannot open " + path);
  std::string line;
  int32_t n = 0;
  struct Edge {
    int32_t u, v, w;
  };
  std::vector<Edge> edges;
  bool has0 = false;
  while (std::getline(in, line)) {
    if (line.empty() || line[0] == 'c') continue;
    if (line[0] == 'p') {
      std::istringstream ss(line);
      std::string tag, kind;
      int64_t m = 0;
      ss >> tag >> kind >> n >> m;
      edges.reserve(static_cast<std::size_t>(m));
    } else if (line[0] == 'a') {
      std::istringstream ss(line);
      std::string tag;
      int32_t a = 0, b = 0, w = 0;
      ss >> tag >> a >> b >> w;
      if (a == 0 || b == 0) has0 = true;
      edges.push_back({a, b, w});
    }
  }
  if (!has0) {
    for (auto& e : edges) {
      --e.u;
      --e.v;
    }
  }
  bmssp::Graph g;
  g.order = n;
  g.source = 0;
  g.offset.assign(static_cast<std::size_t>(n) + 1, 0);
  for (const auto& e : edges) g.offset[static_cast<std::size_t>(e.u) + 1]++;
  for (int32_t i = 0; i < n; ++i) g.offset[static_cast<std::size_t>(i) + 1] += g.offset[i];
  g.target.resize(edges.size());
  g.weight.resize(edges.size());
  std::vector<uint32_t> cursor(g.offset.begin(), g.offset.end() - 1);
  for (const auto& e : edges) {
    const uint32_t at = cursor[e.u]++;
    g.target[at] = e.v;
    g.weight[at] = e.w;
  }
  return g;
}

template<class T>
int64_t checksum(const std::vector<T>& dist) {
  int64_t sum = 0;
  for (T d : dist) {
    if constexpr (std::is_integral_v<T>) {
      if (d == bmssp::fast::infinity.distance) continue;
    } else if (!std::isfinite(d)) continue;
    sum += static_cast<int64_t>(d);
  }
  return sum;
}

double mean(const std::vector<double>& v) {
  double s = 0;
  for (double x : v) s += x;
  return s / static_cast<double>(v.size());
}

double sd(const std::vector<double>& v) {
  const double m = mean(v);
  double acc = 0;
  for (double x : v) acc += (x - m) * (x - m);
  return std::sqrt(acc / static_cast<double>(v.size()));
}

}  // namespace

int main(int argc, char** argv) {
  if (argc < 2) {
    std::cerr << "usage: run-dimacs <file.gr> [reps] [--bmssp=fast|--bmssp=counted]\n";
    return 2;
  }
  int reps = 5;
  bool counted = false;
  int i = 2;
  if (i < argc && argv[i][0] != '-') {
    const std::string_view arg(argv[i++]);
    const auto parsed = std::from_chars(arg.data(), arg.data() + arg.size(), reps);
    if (parsed.ec != std::errc{} || parsed.ptr != arg.data()+arg.size() || reps < 1) return 2;
  }
  if (i < argc) {
    const std::string_view option(argv[i++]);
    if (option == "--bmssp=counted") counted = true;
    else if (option != "--bmssp=fast") return 2;
  }
  if (i != argc) return 2;
  std::cerr << "loading " << argv[1] << "\n" << std::flush;
  const bmssp::Graph g = loadDimacs(argv[1]);
  const bmssp::Params params = bmssp::paperParameters(g.order);
  std::cerr << "n=" << g.order << " m=" << g.edgeCount() << " k=" << params.k << " t=" << params.t << "\n" << std::flush;

  std::vector<double> dTimes, bTimes;
  int64_t dSum = 0, bSum = 0;
  for (int i = 0; i < reps; ++i) {
    bmssp::OpCounts ops;
    const auto t0 = std::chrono::steady_clock::now();
    const auto dist = bmssp::solveDijkstra(g, ops);
    const double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
    dTimes.push_back(ms);
    dSum = checksum(dist);
    std::cerr << "dijkstra rep " << (i + 1) << " " << ms << " ms checksum " << dSum << "\n" << std::flush;
  }
  for (int i = 0; i < reps; ++i) {
    bmssp::OpCounts ops;
    auto timeSolve = [&](auto solve) {
      const auto t0 = std::chrono::steady_clock::now();
      const auto dist = solve();
      const double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
      bTimes.push_back(ms);
      bSum = checksum(dist);
      std::cerr << "bmssp rep " << (i + 1) << " " << ms << " ms checksum " << bSum << "\n" << std::flush;
    };
    if (counted) timeSolve([&] { return bmssp::solveBmssp(g, params, ops); });
    else timeSolve([&] { return bmssp::fast::Solver(g, params).solve(); });
  }

  std::cout << "dijkstra_ms_mean " << mean(dTimes) << "\n";
  std::cout << "dijkstra_ms_sd " << sd(dTimes) << "\n";
  std::cout << "dijkstra_checksum " << dSum << "\n";
  std::cout << "bmssp_ms_mean " << mean(bTimes) << "\n";
  std::cout << "bmssp_ms_sd " << sd(bTimes) << "\n";
  std::cout << "bmssp_checksum " << bSum << "\n";
  std::cout << "match " << (dSum == bSum ? "yes" : "no") << "\n";
  return dSum == bSum ? 0 : 1;
}
