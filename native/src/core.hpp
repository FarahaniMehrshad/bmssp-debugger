// Shared primitives for the native benchmark engine.
//
// Everything here mirrors a TypeScript counterpart in src/core exactly — the
// RNG bit-for-bit, PathKey ordering, the op-count model — because the engine
// is validated by reproducing the TS engine's distances *and* op counts.
#pragma once

#include <cmath>
#include <cstdint>
#include <limits>
#include <vector>

namespace bmssp {

constexpr double kInf = std::numeric_limits<double>::infinity();

// ── src/core/util/random.ts ────────────────────────────────────────────────

/// mulberry32 — identical bit patterns to the JS version (Math.imul and >>>
/// are exactly 32-bit unsigned arithmetic).
class Mulberry32 {
 public:
  explicit Mulberry32(uint32_t seed) : a_(seed) {}
  double next() {
    a_ += 0x6d2b79f5u;
    uint32_t t = (a_ ^ (a_ >> 15)) * (1u | a_);
    t = (t + ((t ^ (t >> 7)) * (61u | t))) ^ t;
    return static_cast<double>(t ^ (t >> 14)) / 4294967296.0;
  }

 private:
  uint32_t a_;
};

inline int64_t randomInt(Mulberry32& rng, int64_t lo, int64_t hi) {
  return lo + static_cast<int64_t>(std::floor(rng.next() * static_cast<double>(hi - lo + 1)));
}

template <typename T>
void shuffle(std::vector<T>& items, Mulberry32& rng) {
  for (int64_t i = static_cast<int64_t>(items.size()) - 1; i > 0; --i) {
    const auto j = static_cast<int64_t>(std::floor(rng.next() * static_cast<double>(i + 1)));
    std::swap(items[i], items[j]);
  }
}

// ── src/core/metrics/OpCounts.ts ───────────────────────────────────────────

struct OpCounts {
  uint64_t relax = 0;
  uint64_t improve = 0;
  uint64_t compare = 0;
  uint64_t insert = 0;
  uint64_t extract = 0;
  uint64_t decreaseKey = 0;
  uint64_t scan = 0;

  uint64_t total() const { return relax + improve + compare + insert + extract + decreaseKey + scan; }
  bool operator==(const OpCounts&) const = default;
};

// ── src/core/graph/pathKey.ts ──────────────────────────────────────────────

/// Assumption 2.1's ⟨length, hops, vertex⟩. Doubles throughout so that the
/// infinities of unreached vertices and of B = ∞ behave exactly as in JS.
struct PathKey {
  double dist;
  double hops;
  double vertex;
};

constexpr PathKey kInfiniteKey{kInf, kInf, kInf};

inline int compareKeys(const PathKey& a, const PathKey& b) {
  if (a.dist != b.dist) return a.dist < b.dist ? -1 : 1;
  if (a.hops != b.hops) return a.hops < b.hops ? -1 : 1;
  if (a.vertex != b.vertex) return a.vertex < b.vertex ? -1 : 1;
  return 0;
}
inline bool keyLess(const PathKey& a, const PathKey& b) { return compareKeys(a, b) < 0; }
inline bool keyAtMost(const PathKey& a, const PathKey& b) { return compareKeys(a, b) <= 0; }
inline bool keyInRange(const PathKey& x, const PathKey& lo, const PathKey& hi) {
  return keyAtMost(lo, x) && keyLess(x, hi);
}
inline PathKey minKey(const PathKey& a, const PathKey& b) { return keyLess(b, a) ? b : a; }
inline PathKey maxKey(const PathKey& a, const PathKey& b) { return keyLess(a, b) ? b : a; }

struct Ranked {
  int32_t key;
  PathKey rank;
};

// ── src/core/algorithm/LabelStore.ts (the parts the algorithms read) ───────

struct Labels {
  std::vector<double> dist;
  std::vector<double> hops;  // double so ∞ + 1 = ∞, as in JS
  std::vector<int32_t> pred;
  OpCounts& ops;

  Labels(int32_t order, int32_t source, OpCounts& counts)
      : dist(order, kInf), hops(order, kInf), pred(order, -1), ops(counts) {
    dist[source] = 0;
    hops[source] = 0;
  }

  PathKey keyOf(int32_t v) const { return {dist[v], hops[v], static_cast<double>(v)}; }
  PathKey candidateKey(int32_t u, int32_t v, double w) const {
    return {dist[u] + w, hops[u] + 1, static_cast<double>(v)};
  }

  /// ⟨d̂[u] + w, hops[u] + 1, u⟩ ≤ ⟨d̂[v], hops[v], pred[v]⟩ — see LabelStore.improves.
  bool improves(int32_t u, int32_t v, double w) const {
    const double length = dist[u] + w;
    const double current = dist[v];
    if (length != current) return length < current;
    if (length == kInf) return false;
    const double h = hops[u] + 1;
    if (h != hops[v]) return h < hops[v];
    return u <= pred[v];
  }

  void relax(int32_t u, int32_t v, double value) {
    ops.improve++;
    dist[v] = value;
    hops[v] = hops[u] + 1;
    pred[v] = u;
  }
};

// ── Insertion-ordered integer set (JS Set<number> semantics) ───────────────

/// Iterates in first-insertion order like a JS Set; membership is an
/// open-addressing hash, so large sets cost O(1) per operation.
class OrderedSet {
 public:
  OrderedSet() = default;
  explicit OrderedSet(const std::vector<int32_t>& items) {
    reserve(items.size());
    for (int32_t v : items) add(v);
  }

  bool add(int32_t v) {
    if ((order_.size() + 1) * 2 > table_.size()) grow((order_.size() + 1) * 2);
    std::size_t slot = find(v);
    if (table_[slot] == v) return false;
    table_[slot] = v;
    order_.push_back(v);
    return true;
  }
  bool contains(int32_t v) const {
    if (table_.empty()) return false;
    return table_[find(v)] == v;
  }
  std::size_t size() const { return order_.size(); }
  bool empty() const { return order_.empty(); }
  const std::vector<int32_t>& items() const { return order_; }
  auto begin() const { return order_.begin(); }
  auto end() const { return order_.end(); }
  void reserve(std::size_t n) {
    if (n * 2 > table_.size()) grow(n * 2);
    order_.reserve(n);
  }

 private:
  std::vector<int32_t> order_;
  std::vector<int32_t> table_;  // -1 = empty slot

  static uint32_t hash(int32_t v) {
    uint32_t h = static_cast<uint32_t>(v) * 2654435761u;
    return h ^ (h >> 16);
  }
  std::size_t find(int32_t v) const {
    const std::size_t mask = table_.size() - 1;
    std::size_t slot = hash(v) & mask;
    while (table_[slot] != -1 && table_[slot] != v) slot = (slot + 1) & mask;
    return slot;
  }
  void grow(std::size_t atLeast) {
    std::size_t capacity = 16;
    while (capacity < atLeast) capacity <<= 1;
    table_.assign(capacity, -1);
    for (int32_t v : order_) table_[find(v)] = v;
  }
};

}  // namespace bmssp
