// CSR digraph and a bit-exact port of src/core/graph/generate.ts.
#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <stdexcept>
#include <vector>

#include "core.hpp"

namespace bmssp {

/// Compressed sparse rows: the out-edges of u are [offset[u], offset[u+1]),
/// in increasing original edge index — the same order buildAdjacency yields.
struct Graph {
  int32_t order = 0;
  int32_t source = 0;
  std::vector<uint32_t> offset;  // order + 1
  std::vector<int32_t> target;
  std::vector<int32_t> weight;

  std::size_t edgeCount() const { return target.size(); }
};

struct GenerationParams {
  int32_t order;
  int64_t size;
  int32_t weightMin;
  int32_t weightMax;
  uint32_t seed;
  double sparsity;
  int32_t source;
};

namespace detail {

/// Open-addressing set of u·order + v keys, for de-duplicating edges.
class EdgeKeySet {
 public:
  explicit EdgeKeySet(std::size_t expected) {
    std::size_t capacity = 16;
    while (capacity < expected * 2) capacity <<= 1;
    table_.assign(capacity, kEmpty);
  }
  /// True if the key was newly added.
  bool add(uint64_t key) {
    const std::size_t mask = table_.size() - 1;
    std::size_t slot = mix(key) & mask;
    while (table_[slot] != kEmpty) {
      if (table_[slot] == key) return false;
      slot = (slot + 1) & mask;
    }
    table_[slot] = key;
    return true;
  }

 private:
  static constexpr uint64_t kEmpty = ~uint64_t{0};
  std::vector<uint64_t> table_;
  static uint64_t mix(uint64_t x) {
    x ^= x >> 33;
    x *= 0xff51afd7ed558ccdULL;
    x ^= x >> 33;
    return x;
  }
};

}  // namespace detail

/// Same random reachable digraph as generateTopology() for the same params:
/// a spanning arborescence out of the source, topped up to `size` edges.
inline Graph generateGraph(const GenerationParams& p) {
  if (p.order < 1) throw std::invalid_argument("order must be positive");
  const uint32_t seed = p.seed == 0 ? 1u : p.seed;  // `seed >>> 0 || 1`
  Mulberry32 rng(seed);
  const int64_t order = p.order;
  const int64_t target = std::max<int64_t>(order - 1, std::min<int64_t>(p.size, order * (order - 1)));

  std::vector<int32_t> us, vs, ws;
  us.reserve(target);
  vs.reserve(target);
  ws.reserve(target);
  detail::EdgeKeySet seen(static_cast<std::size_t>(target));

  // The weight is drawn only when an edge is accepted, exactly as in tryAdd.
  auto tryAdd = [&](int64_t u, int64_t v) {
    if (u == v) return false;
    if (!seen.add(static_cast<uint64_t>(u * order + v))) return false;
    us.push_back(static_cast<int32_t>(u));
    vs.push_back(static_cast<int32_t>(v));
    ws.push_back(static_cast<int32_t>(randomInt(rng, p.weightMin, p.weightMax)));
    return true;
  };

  std::vector<int32_t> reached;
  reached.reserve(order);
  reached.push_back(p.source);
  std::vector<int32_t> remaining;
  remaining.reserve(order);
  for (int32_t i = 0; i < p.order; ++i)
    if (i != p.source) remaining.push_back(i);
  shuffle(remaining, rng);

  for (int32_t v : remaining) {
    const double raw = static_cast<double>(reached.size()) * (1.0 - p.sparsity * 0.85);
    const int64_t span = std::max<int64_t>(1, static_cast<int64_t>(std::round(raw)));
    const int64_t index = static_cast<int64_t>(reached.size()) - 1 -
                          static_cast<int64_t>(std::floor(rng.next() * static_cast<double>(span)));
    const int32_t u = index >= 0 ? reached[index] : p.source;
    tryAdd(u, v);
    reached.push_back(v);
  }

  int64_t guard = 0;
  while (static_cast<int64_t>(us.size()) < target && guard++ < target * 60) {
    const int64_t u = static_cast<int64_t>(std::floor(rng.next() * static_cast<double>(order)));
    int64_t v = static_cast<int64_t>(std::floor(rng.next() * static_cast<double>(order)));
    if (rng.next() < 0.65) {
      v = std::min(order - 1, std::max<int64_t>(0, u + 1 + static_cast<int64_t>(std::floor(rng.next() * 4))));
    }
    tryAdd(u, v);
  }

  // Counting sort by tail keeps each vertex's edges in original index order.
  Graph g;
  g.order = p.order;
  g.source = p.source;
  g.offset.assign(static_cast<std::size_t>(order) + 1, 0);
  for (int32_t u : us) g.offset[static_cast<std::size_t>(u) + 1]++;
  for (int64_t i = 0; i < order; ++i) g.offset[i + 1] += g.offset[i];
  g.target.resize(us.size());
  g.weight.resize(us.size());
  std::vector<uint32_t> cursor(g.offset.begin(), g.offset.end() - 1);
  for (std::size_t e = 0; e < us.size(); ++e) {
    const uint32_t at = cursor[us[e]]++;
    g.target[at] = vs[e];
    g.weight[at] = ws[e];
  }
  return g;
}

}  // namespace bmssp
