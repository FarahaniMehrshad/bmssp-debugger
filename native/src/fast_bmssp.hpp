#pragma once

#include "algorithms.hpp"
#include <algorithm>
#include <compare>
#include <limits>
#include <functional>
#include <array>
#include <bit>

namespace bmssp::fast {

struct Key {
  int64_t distance;
  int32_t hops, vertex;
  auto operator<=>(const Key&) const = default;
};
constexpr Key infinity{std::numeric_limits<int64_t>::max(), INT32_MAX, INT32_MAX};

// Blocks are ordered by an exclusive upper bound. Entries inside a block
// are unordered. A vertex index makes decrease-key and erase swap-and-pop.
class Queue {
  struct Block {
    Key upper;
    std::vector<Key> keys;
  };
 public:
  struct Position { int block = -1, slot = 0; };

  Queue(std::size_t capacity, Key bound, std::vector<Position>& index)
      : capacity_(capacity), bound_(bound), index_(index) {
    blocks_.push_back({bound, {}});
    order_.push_back(0);
  }
  ~Queue() {
    for (int id : order_)
      for (Key key : blocks_[id].keys) index_[key.vertex].block = -1;
  }
  bool empty() const { return size_ == 0; }
  bool erase(int v) {
    Position pos = index_[v];
    if (pos.block < 0) return false;
    auto& keys = blocks_[pos.block].keys;
    keys[pos.slot] = keys.back();
    index_[keys[pos.slot].vertex].slot = pos.slot;
    keys.pop_back();
    index_[v].block = -1;
    --size_;
    return true;
  }
  void insert(Key key) {
    Position pos = index_[key.vertex];
    if (pos.block >= 0) {
      if (blocks_[pos.block].keys[pos.slot] <= key) return;
      erase(key.vertex);
    }
    auto it = locate(key);
    const int id = *it;
    auto& keys = blocks_[id].keys;
    index_[key.vertex] = {id, static_cast<int>(keys.size())};
    keys.push_back(key);
    ++size_;
    if (keys.size() > 2 * capacity_) split(id, it - order_.begin());
  }

  Key pull(std::vector<int>& out) {
    while (!order_.empty()) {
      // Consume smallest blocks from the end of the descending index.
      const int id = order_.back();
      auto& keys = blocks_[id].keys;
      if (keys.empty() && order_.size() == 1) return bound_;
      const auto count = std::min(capacity_ - out.size(), keys.size());
      if (!count && !keys.empty()) return *std::min_element(keys.begin(), keys.end());
      if (count < keys.size()) {
        auto sep = keys.begin() + count;
        std::nth_element(keys.begin(), sep, keys.end());
        const Key bound = *sep;
        for (auto i = keys.begin(); i != sep; ++i) take(*i, out);
        keys.erase(keys.begin(), sep);
        reindex(id);
        return bound;
      }
      for (Key key : keys) take(key, out);
      keys.clear();
      if (order_.size() == 1) return bound_;
      order_.pop_back();
      free_.push_back(id);
    }
    return bound_;
  }

 private:
  std::size_t capacity_, size_ = 0;
  Key bound_;
  std::vector<Position>& index_;
  std::vector<Block> blocks_;
  std::vector<int> order_, free_;
  std::vector<int>::iterator locate(Key key) {
    auto it = std::partition_point(order_.begin(), order_.end(),
                                   [&](int id) { return blocks_[id].upper > key; });
    return std::prev(it);
  }
  void take(Key key, std::vector<int>& out) {
    index_[key.vertex].block = -1;
    out.push_back(key.vertex);
    --size_;
  }
  void reindex(int id) {
    const auto& keys = blocks_[id].keys;
    for (int i = 0; i < static_cast<int>(keys.size()); ++i)
      index_[keys[i].vertex] = {id, i};
  }
  void split(int id, std::size_t at) {
    int low;
    if (free_.empty()) {
      low = static_cast<int>(blocks_.size());
      blocks_.emplace_back();
    } else {
      low = free_.back();
      free_.pop_back();
    }
    auto& keys = blocks_[id].keys;
    auto mid = keys.begin() + keys.size() / 2;
    std::nth_element(keys.begin(), mid, keys.end());
    blocks_[low].upper = *mid;
    blocks_[low].keys.assign(keys.begin(), mid);
    keys.erase(keys.begin(), mid);
    order_.insert(order_.begin() + at + 1, low);
    reindex(low);
    reindex(id);
  }
};

class Solver {
  struct Label { int64_t d = infinity.distance; int hops = INT32_MAX, pred = -1; };
  struct Scratch {
    std::vector<int> witnesses, pivots, frontier, next, pulled, complete;
    std::vector<Queue::Position> index;
  };
  const Graph& g_;
  Params params_;
  int top_;
  std::vector<Label> labels_;
  std::vector<uint32_t> completeMask_;
  std::vector<int> mark_, root_, count_;
  std::vector<Scratch> scratch_;
  std::vector<Key> heap_;
  // Frontiers are sets. Group large batches by vertex range so nearby
  // CSR offsets and labels can share cache lines during the next pass.
  std::vector<int> grouped_;
  void group(std::vector<int>& batch) {
    if (batch.size() < 2048) return;
    std::array<std::size_t, 256> cursor{};
    const unsigned shift = std::bit_width(static_cast<unsigned>(g_.order-1)) - 8;
    for (int v : batch) ++cursor[static_cast<unsigned>(v) >> shift];
    std::size_t begin = 0;
    for (auto& end : cursor) {
      auto count = end;
      end = begin;
      begin += count;
    }
    grouped_.resize(batch.size());
    for (int v : batch) grouped_[cursor[static_cast<unsigned>(v) >> shift]++] = v;
    batch.swap(grouped_);
  }
  Key key(int v) const { return {labels_[v].d, labels_[v].hops, v}; }

  template<class F>
  void relax(int u, Key bound, F accept, bool bounded = false) {
    const auto from = labels_[u];
    for (auto e = g_.offset[u]; e < g_.offset[u+1]; ++e) {
      const int v = g_.target[e];
      auto& to = labels_[v];
      Key candidate{from.d + g_.weight[e], from.hops + 1, v};
      if (candidate.distance > to.d ||
          (candidate.distance == to.d && (candidate.hops > to.hops ||
           (candidate.hops == to.hops && u > to.pred)))) continue;
      if (bounded && candidate >= bound) continue;
      to = {candidate.distance, candidate.hops, u};
      if (candidate < bound) accept(candidate);
    }
  }

  // Random vertex order requires three dependent reads: row offsets, edge
  // targets, then destination labels. Overlap those reads across vertices.
  template<class F>
  void visit(const std::vector<int>& vertices, F fn) {
#if defined(__GNUC__) || defined(__clang__)
    auto prefetchRow = [&](int v) {
      auto e = g_.offset[v];
      if (e < g_.target.size()) {
        __builtin_prefetch(&g_.target[e]);
        __builtin_prefetch(&g_.weight[e]);
      }
    };
    auto prefetchLabels = [&](int v) {
      auto end = std::min<uint64_t>(g_.offset[v+1], uint64_t(g_.offset[v])+4);
      for (auto e = g_.offset[v]; e < end; ++e)
        __builtin_prefetch(&labels_[g_.target[e]], 1);
    };
    std::size_t i = 0;
    for (; i + 64 < vertices.size(); ++i) {
      __builtin_prefetch(&g_.offset[vertices[i+64]]);
      __builtin_prefetch(&labels_[vertices[i+64]]);
      prefetchRow(vertices[i+32]);
      prefetchLabels(vertices[i+12]);
      fn(vertices[i]);
    }
    for (; i < vertices.size(); ++i) fn(vertices[i]);
#else
    for (int v : vertices) fn(v);
#endif
  }

  void findPivots(Scratch& s, Key bound, const std::vector<int>& sources) {
    s.witnesses = sources;
    s.frontier = sources;
    for (int u : sources) mark_[u] = 0;
    for (int round = 1; round <= params_.k; ++round) {
      s.next.clear();
      visit(s.frontier, [&](int u) {
        relax(u, bound, [&](Key k) {
          const int v = k.vertex;
          if (mark_[v] < 0) s.witnesses.push_back(v);
          if (mark_[v] != round) s.next.push_back(v);
          mark_[v] = round;
        });
      });
      if (s.witnesses.size() > sources.size() * params_.k) {
        s.pivots = sources;
        for (int u : s.witnesses) mark_[u] = -1;
        return;
      }
      s.frontier.swap(s.next);
      if (s.frontier.empty()) break;
    }
    if (params_.k == 2) {
      // A root has subtree size at least two exactly when it has a child.
      constexpr int child = 4, parent = 8;
      for (int u : s.witnesses) mark_[u] = 0;
      visit(s.witnesses, [&](int u) {
        for (auto e = g_.offset[u]; e < g_.offset[u+1]; ++e) {
          const int v = g_.target[e];
          if (mark_[v] >= 0 && labels_[v].pred == u && labels_[v].hops == labels_[u].hops + 1 &&
              labels_[v].d == labels_[u].d + g_.weight[e]) {
            mark_[u] |= parent;
            mark_[v] |= child;
          }
        }
      });
      s.pivots.clear();
      for (int u : sources) if (mark_[u] == parent) s.pivots.push_back(u);
      for (int u : s.witnesses) mark_[u] = -1;
      return;
    }
    for (int u : s.witnesses) { root_[u] = u; count_[u] = 0; }
    for (int u : s.witnesses) {
      for (auto e = g_.offset[u]; e < g_.offset[u+1]; ++e) {
        const int v = g_.target[e];
        if (mark_[v] >= 0 && labels_[v].pred == u && labels_[v].hops == labels_[u].hops + 1 &&
            labels_[v].d == labels_[u].d + g_.weight[e]) root_[v] = u;
      }
    }
    for (int u : s.witnesses) {
      int v = u;
      while (v != root_[v]) {
        root_[v] = root_[root_[v]];
        v = root_[v];
      }
      ++count_[v];
      mark_[u] = -1;
    }
    s.pivots.clear();
    for (int u : sources) if (count_[u] >= params_.k) s.pivots.push_back(u);
  }

  Key base(Key bound, int start, std::vector<int>& complete) {
    heap_.assign(1, key(start));
    while (!heap_.empty()) {
      std::pop_heap(heap_.begin(), heap_.end(), std::greater<Key>());
      const auto first = heap_.back();
      heap_.pop_back();
      if (first != key(first.vertex) ||
          std::find(complete.begin(), complete.end(), first.vertex) != complete.end()) continue;
      complete.push_back(first.vertex);
      relax(first.vertex, bound, [&](Key k) {
        heap_.push_back(k);
        std::push_heap(heap_.begin(), heap_.end(), std::greater<Key>());
      }, true);
      if (complete.size() > static_cast<unsigned>(params_.k)) {
        complete.pop_back();
        return first;
      }
    }
    return bound;
  }

  Key run(int level, Key bound, const std::vector<int>& sources) {
    auto& s = scratch_[level];
    s.complete.clear();
    if (!level) return base(bound, sources.front(), s.complete);
    findPivots(s, bound, sources);
    Key result = bound;
    if (!s.pivots.empty()) {
      const auto capacity = uint64_t{1} << ((level-1) * params_.t);
      const auto quota = (uint64_t{1} << (level * params_.t)) * params_.k;
      if (s.index.empty()) s.index.resize(g_.order);
      Queue queue(capacity, bound, s.index);
      for (int p : s.pivots) queue.insert(key(p));
      // At the top the quota covers the entire graph and the caller only
      // consumes distances, so omit the final list of completed vertices.
      const uint32_t bit = uint32_t{1} << level;
      while (!queue.empty() && s.complete.size() < quota) {
        s.pulled.clear();
        const Key separator = queue.pull(s.pulled);
        group(s.pulled);
        result = run(level-1, separator, s.pulled);
        group(scratch_[level-1].complete);
        visit(scratch_[level-1].complete, [&](int u) {
          queue.erase(u);
          if (level != top_ && !(completeMask_[u] & bit)) {
            completeMask_[u] |= bit;
            s.complete.push_back(u);
          }
          // The two insertion ranges share a boundary; the ordered block
          // index routes both ordinary and prepended entries by their keys.
          relax(u, bound, [&](Key k) { if (k >= result) queue.insert(k); });
        });
        for (int v : s.pulled) {
          Key k = key(v);
          if (result <= k && k < separator) queue.insert(k);
        }
      }
      if (queue.empty()) result = bound;
    }
    if (level != top_) {
      const uint32_t bit = uint32_t{1} << level;
      for (int u : s.witnesses)
        if (!(completeMask_[u] & bit) && key(u) < result) s.complete.push_back(u);
      for (int u : s.complete) completeMask_[u] &= ~bit;
    }
    return result;
  }

 public:
  Solver(const Graph& graph, Params params)
      : g_(graph), params_(params), top_(topLevelFor(graph.order, params.t)),
        labels_(graph.order), completeMask_(graph.order), mark_(graph.order, -1),
        root_(params.k == 2 ? 0 : graph.order), count_(root_.size()), scratch_(top_+1) {}
  std::vector<int64_t> solve() {
    labels_[g_.source] = {0, 0, -1};
    run(top_, infinity, {g_.source});
    std::vector<int64_t> dist;
    dist.reserve(g_.order);
    for (auto label : labels_) dist.push_back(label.d);
    return dist;
  }
};
}  // namespace bmssp::fast
