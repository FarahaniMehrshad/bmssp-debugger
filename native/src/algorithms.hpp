// Ports of heapDijkstra.ts, findPivots.ts, baseCase.ts and bmssp.ts — the
// untraced logic only, with the same Set iteration orders and op charges.
#pragma once

#include <cmath>
#include <cstdint>
#include <unordered_map>
#include <vector>

#include "core.hpp"
#include "graph.hpp"
#include "structures.hpp"

namespace bmssp {

struct Params {
  int k;
  int t;
};

/// paperParameters(): k = ⌊log^{1/3} n⌋, t = ⌊log^{2/3} n⌋, each ≥ 1.
inline Params paperParameters(int64_t n) {
  const double log = std::log2(static_cast<double>(std::max<int64_t>(2, n)));
  const double c = std::cbrt(log);
  return {std::max(1, static_cast<int>(std::floor(c))), std::max(1, static_cast<int>(std::floor(std::pow(c, 2))))};
}

/// topLevelFor(): ⌈log₂ n / t⌉, at least 1.
inline int topLevelFor(int64_t order, int t) {
  return std::max(1, static_cast<int>(std::ceil(std::log2(static_cast<double>(std::max<int64_t>(2, order))) / t)));
}

// ── heapDijkstra.ts ─────────────────────────────────────────────────────────

inline std::vector<double> solveDijkstra(const Graph& g, OpCounts& ops) {
  Labels labels(g.order, g.source, ops);
  std::vector<int32_t> position(g.order, -1);
  BinaryHeap heap(position, ops);
  heap.insert(g.source, labels.keyOf(g.source));
  while (heap.size() > 0) {
    const int32_t u = heap.extractMin().key;
    for (uint32_t e = g.offset[u]; e < g.offset[u + 1]; ++e) {
      const int32_t v = g.target[e];
      const double candidate = labels.dist[u] + g.weight[e];
      ops.relax++;
      if (!(candidate < labels.dist[v])) continue;
      labels.relax(u, v, candidate);
      if (!heap.has(v)) heap.insert(v, labels.keyOf(v));
      else heap.decreaseKey(v, labels.keyOf(v));
    }
  }
  return std::move(labels.dist);
}

// ── BMSSP (Algorithms 1–3) ──────────────────────────────────────────────────

class BmsspSolver {
 public:
  BmsspSolver(const Graph& g, Params params, OpCounts& ops)
      : g_(g), params_(params), ops_(ops), labels_(g.order, g.source, ops), heapPosition_(g.order, -1) {}

  std::vector<double> solve() {
    topLevel_ = topLevelFor(g_.order, params_.t);
    // Sized once: queues hold references into these arrays, so the outer
    // vector must never reallocate while a recursion is running.
    queueIndex_.assign(static_cast<std::size_t>(topLevel_) + 1, {});
    OrderedSet sources;
    sources.add(g_.source);
    run(topLevel_, kInfiniteKey, sources);
    return std::move(labels_.dist);
  }

 private:
  struct Bounded {
    PathKey boundPrime;
    OrderedSet complete;
  };
  struct Pivots {
    OrderedSet pivots;
    OrderedSet witnesses;
  };

  const Graph& g_;
  Params params_;
  OpCounts& ops_;
  Labels labels_;
  std::vector<int32_t> heapPosition_;
  /// One key → entry index per recursion depth (see BlockQueue).
  std::vector<std::vector<int32_t>> queueIndex_;
  int topLevel_ = 1;

  std::vector<int32_t>& queueIndexAt(int depth) {
    std::vector<int32_t>& index = queueIndex_.at(static_cast<std::size_t>(depth));
    if (index.empty()) index.assign(g_.order, -1);
    return index;
  }

  // Algorithm 3
  Bounded run(int level, const PathKey& bound, const OrderedSet& sources) {
    if (level == 0) return baseCase(bound, sources);

    Pivots found = findPivots(bound, sources);
    const OrderedSet& pivots = found.pivots;
    const OrderedSet& witnesses = found.witnesses;

    const auto capacity = static_cast<int64_t>(std::max(1.0, std::pow(2.0, (level - 1) * params_.t)));
    BlockQueue queue(capacity, bound, ops_, queueIndexAt(topLevel_ - level));
    for (int32_t x : pivots) queue.insert(x, labels_.keyOf(x));

    PathKey boundPrimeI = bound;
    if (!pivots.empty()) {
      boundPrimeI = labels_.keyOf(pivots.items()[0]);
      for (std::size_t i = 1; i < pivots.size(); ++i) boundPrimeI = minKey(boundPrimeI, labels_.keyOf(pivots.items()[i]));
    }
    if (pivots.size() > 1) ops_.compare += pivots.size() - 1;

    OrderedSet complete;
    const double workCap = params_.k * std::pow(2.0, level * params_.t);
    bool exhausted = false;

    for (;;) {
      const bool keepGoing = static_cast<double>(complete.size()) < workCap && !queue.empty();
      if (!keepGoing) {
        exhausted = queue.empty();
        break;
      }
      PullResult pulled = queue.pull();
      OrderedSet subFrontier;
      subFrontier.reserve(pulled.items.size());
      for (const Ranked& item : pulled.items) subFrontier.add(item.key);
      const PathKey subBound = pulled.separator;

      Bounded sub = run(level - 1, subBound, subFrontier);
      boundPrimeI = sub.boundPrime;
      for (int32_t v : sub.complete) complete.add(v);

      std::vector<Ranked> carry;
      for (int32_t u : sub.complete) {
        for (uint32_t e = g_.offset[u]; e < g_.offset[u + 1]; ++e) {
          const int32_t v = g_.target[e];
          const double w = g_.weight[e];
          const double candidate = labels_.dist[u] + w;
          ops_.relax++;
          if (!labels_.improves(u, v, w)) continue;
          labels_.relax(u, v, candidate);
          const PathKey reached = labels_.keyOf(v);
          if (keyInRange(reached, subBound, bound)) {
            queue.insert(v, reached);
            continue;
          }
          if (keyInRange(reached, boundPrimeI, subBound)) carry.push_back({v, reached});
        }
      }

      ops_.scan += subFrontier.size();
      for (int32_t v : subFrontier) {
        const PathKey r = labels_.keyOf(v);
        if (keyInRange(r, boundPrimeI, subBound)) carry.push_back({v, r});
      }
      queue.batchPrepend(carry);
    }

    const PathKey boundPrime = exhausted ? bound : minKey(boundPrimeI, bound);
    ops_.scan += witnesses.size();
    for (int32_t v : witnesses)
      if (keyLess(labels_.keyOf(v), boundPrime)) complete.add(v);
    return {boundPrime, std::move(complete)};
  }

  // Algorithm 1
  Pivots findPivots(const PathKey& bound, const OrderedSet& sources) {
    const int k = params_.k;
    OrderedSet witnesses(sources.items());
    OrderedSet previous(sources.items());

    for (int round = 1; round <= k; ++round) {
      OrderedSet discovered;
      for (int32_t u : previous) {
        for (uint32_t e = g_.offset[u]; e < g_.offset[u + 1]; ++e) {
          const int32_t v = g_.target[e];
          const double w = g_.weight[e];
          const double candidate = labels_.dist[u] + w;
          ops_.relax++;
          if (!labels_.improves(u, v, w)) continue;
          labels_.relax(u, v, candidate);
          if (!keyLess(labels_.keyOf(v), bound)) continue;
          discovered.add(v);
        }
      }
      for (int32_t v : discovered) witnesses.add(v);
      if (witnesses.size() > static_cast<std::size_t>(k) * sources.size()) {
        return {OrderedSet(sources.items()), std::move(witnesses)};
      }
      previous = std::move(discovered);
    }

    // buildTightForest: only edges out of W; tight means v's recorded path
    // runs through u, so each vertex gets at most one parent.
    std::unordered_map<int32_t, int32_t> parentOf;
    for (int32_t u : witnesses) {
      for (uint32_t e = g_.offset[u]; e < g_.offset[u + 1]; ++e) {
        ops_.scan++;
        const int32_t v = g_.target[e];
        if (!witnesses.contains(v)) continue;
        if (labels_.dist[v] != labels_.dist[u] + g_.weight[e]) continue;
        if (labels_.hops[v] != labels_.hops[u] + 1 || labels_.pred[v] != u) continue;
        parentOf.emplace(v, u);
      }
    }

    // countBySubtreeRoot, with the TS loop's exact `guard++ < order` charge.
    std::unordered_map<int32_t, int64_t> counts;
    for (int32_t v : witnesses) {
      int32_t current = v;
      int64_t guard = 0;
      for (;;) {
        const auto parent = parentOf.find(current);
        if (parent == parentOf.end() || !(guard++ < g_.order)) break;
        current = parent->second;
      }
      ops_.scan += static_cast<uint64_t>(guard + 1);
      counts[current]++;
    }

    OrderedSet pivots;
    for (int32_t u : sources) {
      const auto c = counts.find(u);
      if (c != counts.end() && c->second >= k) pivots.add(u);
    }
    return {std::move(pivots), std::move(witnesses)};
  }

  // Algorithm 2
  Bounded baseCase(const PathKey& bound, const OrderedSet& sources) {
    const int k = params_.k;
    const int32_t start = sources.items()[0];
    OrderedSet settledHere(sources.items());

    {
      BinaryHeap heap(heapPosition_, ops_);
      heap.insert(start, labels_.keyOf(start));
      while (heap.size() > 0 && settledHere.size() < static_cast<std::size_t>(k) + 1) {
        const int32_t u = heap.extractMin().key;
        settledHere.add(u);
        for (uint32_t e = g_.offset[u]; e < g_.offset[u + 1]; ++e) {
          const int32_t v = g_.target[e];
          const double w = g_.weight[e];
          const double candidate = labels_.dist[u] + w;
          ops_.relax++;
          const PathKey candidateKey = labels_.candidateKey(u, v, w);
          if (!(labels_.improves(u, v, w) && keyLess(candidateKey, bound))) continue;
          labels_.relax(u, v, candidate);
          if (!heap.has(v)) heap.insert(v, labels_.keyOf(v));
          else heap.decreaseKey(v, labels_.keyOf(v));
        }
      }
    }

    if (settledHere.size() <= static_cast<std::size_t>(k)) return {bound, std::move(settledHere)};

    PathKey boundPrime = labels_.keyOf(settledHere.items()[0]);
    for (std::size_t i = 1; i < settledHere.size(); ++i) boundPrime = maxKey(boundPrime, labels_.keyOf(settledHere.items()[i]));
    ops_.compare += settledHere.size() - 1;
    ops_.scan += settledHere.size();
    OrderedSet complete;
    for (int32_t v : settledHere)
      if (keyLess(labels_.keyOf(v), boundPrime)) complete.add(v);
    return {boundPrime, std::move(complete)};
  }
};

inline std::vector<double> solveBmssp(const Graph& g, Params params, OpCounts& ops) {
  BmsspSolver solver(g, params, ops);
  return solver.solve();
}

}  // namespace bmssp
