#include "../src/fast_bmssp.hpp"
#include <iostream>

using namespace bmssp;

static void check(const Graph& graph, Params params) {
  OpCounts ops;
  const auto expected = solveDijkstra(graph, ops);
  const auto result = fast::Solver(graph, params).solve();
  for (int v = 0; v < graph.order; ++v) {
    const auto value = std::isfinite(expected[v]) ? static_cast<int64_t>(expected[v]) : INT64_MAX;
    if (result[v] != value) throw std::runtime_error("distance mismatch at vertex " + std::to_string(v));
  }
}

int main() {
  // Duplicated arcs, an equal-length alternative, a zero cycle, and an isolated vertex.
  check(Graph{5, 0, {0, 3, 5, 6, 6, 6}, {1, 1, 2, 2, 3, 1}, {9, 1, 1, 0, 2, 0}}, {2, 1});
  check(Graph{4, 0, {0, 1, 2, 3, 3}, {1, 2, 3}, {INT32_MAX, INT32_MAX, INT32_MAX}}, {2, 1});
  for (uint32_t seed = 1; seed <= 120; ++seed) {
    const int n = 64 + seed;
    auto g = generateGraph({n, n * 4, 0, static_cast<int>(seed % 15), seed, 0.45, int(seed % n)});
    for (Params p : {Params{1, 1}, Params{2, 1}, Params{3, 2}, paperParameters(n)}) check(g, p);
  }

  // A wide frontier spans several queue blocks and crosses the grouping threshold.
  constexpr int order = 16384;
  Graph star;
  star.order = order;
  star.offset.assign(order + 1, order - 1);
  star.offset[0] = 0;
  for (int v = 1; v < order; ++v) {
    star.target.push_back(v);
    star.weight.push_back((v * 97) % 257);
  }
  check(star, paperParameters(order));

  // A child finishes vertex 2 while it is still queued in the parent.
  std::vector<fast::Queue::Position> index(4);
  fast::Queue q(1, fast::infinity, index);
  q.insert({1, 0, 0});
  q.insert({9, 1, 2});
  q.insert({4, 1, 1});
  std::vector<int> batch;
  q.pull(batch);
  if (!q.erase(2)) throw std::runtime_error("missing pending vertex");
  batch.clear();
  q.pull(batch);
  if (batch != std::vector<int>{1} || !q.empty()) throw std::runtime_error("stale vertex retained");
}


