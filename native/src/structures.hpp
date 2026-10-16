// Ports of src/core/structures: select.ts, BinaryHeap.ts and BlockQueue.ts.
// Every comparison and scan is charged exactly where the TS version charges
// it, so op counts match the TS engine one for one.
#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <optional>
#include <stdexcept>
#include <unordered_map>
#include <vector>

#include "core.hpp"

namespace bmssp {

// ── select.ts ───────────────────────────────────────────────────────────────

/// Quickselect with median-of-three pivots, step for step as in selectKth().
template <typename T, typename Compare>
T selectKth(const std::vector<T>& items, std::size_t k, Compare compare) {
  if (k >= items.size()) throw std::out_of_range("selectKth: k out of range");
  std::vector<T> a(items);
  auto median3 = [&](const T& x, const T& y, const T& z) -> const T& {
    if (compare(x, y) < 0) {
      if (compare(y, z) < 0) return y;
      return compare(x, z) < 0 ? z : x;
    }
    if (compare(x, z) < 0) return x;
    return compare(y, z) < 0 ? z : y;
  };
  int64_t lo = 0;
  int64_t hi = static_cast<int64_t>(a.size()) - 1;
  const int64_t kk = static_cast<int64_t>(k);
  while (lo < hi) {
    const T pivot = median3(a[lo], a[(lo + hi) >> 1], a[hi]);
    int64_t i = lo;
    int64_t j = hi;
    while (i <= j) {
      while (compare(a[i], pivot) < 0) i++;
      while (compare(a[j], pivot) > 0) j--;
      if (i <= j) {
        std::swap(a[i], a[j]);
        i++;
        j--;
      }
    }
    if (kk <= j) hi = j;
    else if (kk >= i) lo = i;
    else break;
  }
  return a[k];
}

// ── BinaryHeap.ts ───────────────────────────────────────────────────────────

/// Binary min-heap ordered by PathKey. `position` is a caller-owned array of
/// size n (all -1) shared by every heap of one run; the TS version keeps a
/// Map per heap instead. Only one heap is ever alive at a time per run, and
/// the destructor resets the slots it used.
class BinaryHeap {
 public:
  BinaryHeap(std::vector<int32_t>& position, OpCounts& ops) : position_(position), ops_(ops) {}
  ~BinaryHeap() {
    for (const Ranked& e : entries_) position_[e.key] = -1;
  }
  BinaryHeap(const BinaryHeap&) = delete;
  BinaryHeap& operator=(const BinaryHeap&) = delete;

  std::size_t size() const { return entries_.size(); }
  bool has(int32_t key) const { return position_[key] >= 0; }

  void insert(int32_t key, const PathKey& rank) {
    if (has(key)) {
      decreaseKey(key, rank);
      return;
    }
    ops_.insert++;
    entries_.push_back({key, rank});
    position_[key] = static_cast<int32_t>(entries_.size() - 1);
    siftUp(entries_.size() - 1);
  }

  void decreaseKey(int32_t key, const PathKey& rank) {
    const int32_t i = position_[key];
    if (i < 0) return;
    ops_.compare++;
    if (compareKeys(rank, entries_[i].rank) > 0) return;
    ops_.decreaseKey++;
    entries_[i].rank = rank;
    siftUp(static_cast<std::size_t>(i));
  }

  Ranked extractMin() {
    if (entries_.empty()) throw std::out_of_range("extractMin on an empty heap");
    ops_.extract++;
    const Ranked top = entries_.front();
    const Ranked last = entries_.back();
    entries_.pop_back();
    position_[top.key] = -1;
    if (!entries_.empty()) {
      entries_[0] = last;
      position_[last.key] = 0;
      siftDown(0);
    }
    return top;
  }

 private:
  std::vector<int32_t>& position_;
  OpCounts& ops_;
  std::vector<Ranked> entries_;

  bool less(std::size_t i, std::size_t j) {
    ops_.compare++;
    return compareKeys(entries_[i].rank, entries_[j].rank) < 0;
  }
  void swapAt(std::size_t i, std::size_t j) {
    std::swap(entries_[i], entries_[j]);
    position_[entries_[i].key] = static_cast<int32_t>(i);
    position_[entries_[j].key] = static_cast<int32_t>(j);
  }
  void siftUp(std::size_t i) {
    while (i > 0) {
      const std::size_t parent = (i - 1) >> 1;
      if (!less(i, parent)) break;
      swapAt(i, parent);
      i = parent;
    }
  }
  void siftDown(std::size_t i) {
    for (;;) {
      const std::size_t left = 2 * i + 1;
      const std::size_t right = left + 1;
      std::size_t smallest = i;
      if (left < entries_.size() && less(left, smallest)) smallest = left;
      if (right < entries_.size() && less(right, smallest)) smallest = right;
      if (smallest == i) break;
      swapAt(i, smallest);
      i = smallest;
    }
  }
};

// ── BlockQueue.ts (Lemma 3.3) ───────────────────────────────────────────────

struct PullResult {
  PathKey separator;
  std::vector<Ranked> items;
};

/// Port of BlockQueue. `entryOf` is a caller-owned array of size n (all -1)
/// standing in for the TS per-queue Map: queues alive at the same time sit at
/// different recursion depths, so each depth gets its own array, and the
/// destructor resets the slots this queue still holds.
class BlockQueue {
 public:
  BlockQueue(int64_t capacity, const PathKey& upperBound, OpCounts& ops, std::vector<int32_t>& entryOf)
      : capacity_(std::max<int64_t>(1, capacity)), upperBound_(upperBound), ops_(ops), entryOf_(entryOf) {
    d1_.push_back(newBlock(1, upperBound));
  }
  ~BlockQueue() {
    for (const Block& b : blocks_)
      for (int32_t e : b.items) entryOf_[entries_[e].key] = -1;
  }
  BlockQueue(const BlockQueue&) = delete;
  BlockQueue& operator=(const BlockQueue&) = delete;

  std::size_t size() const { return count_; }
  bool empty() const { return count_ == 0; }

  bool insert(int32_t key, const PathKey& rank) {
    const int32_t previous = entryOf_[key];
    if (previous >= 0) {
      ops_.compare++;
      if (keyAtMost(entries_[previous].rank, rank)) return false;
      remove(previous);
    }
    ops_.insert++;
    const std::size_t index = blockFor(rank);
    const int32_t block = d1_[index];
    place(block, key, rank);
    if (static_cast<int64_t>(blocks_[block].items.size()) > capacity_) split(index);
    return true;
  }

  std::size_t batchPrepend(const std::vector<Ranked>& items) {
    // A JS Map keeps a key's first-insertion position when its value is
    // updated; `order` plus `best` reproduce that iteration order.
    std::vector<int32_t> order;
    std::vector<PathKey> best;
    std::unordered_map<int32_t, int32_t> slotOf;  // key → index in order
    slotOf.reserve(items.size());

    for (const Ranked& item : items) {
      const int32_t current = entryOf_[item.key];
      if (current >= 0) {
        ops_.compare++;
        if (keyAtMost(entries_[current].rank, item.rank)) continue;
        remove(current);
      }
      const auto found = slotOf.find(item.key);
      if (found != slotOf.end()) {
        ops_.compare++;
        if (keyLess(item.rank, best[found->second])) best[found->second] = item.rank;
      } else {
        slotOf.emplace(item.key, static_cast<int32_t>(order.size()));
        order.push_back(item.key);
        best.push_back(item.rank);
      }
    }
    if (order.empty()) return 0;

    std::vector<Ranked> batch;
    batch.reserve(order.size());
    for (std::size_t i = 0; i < order.size(); ++i) batch.push_back({order[i], best[i]});
    std::vector<std::vector<Ranked>> chunks;
    if (static_cast<int64_t>(batch.size()) <= capacity_) chunks.push_back(batch);
    else chunk(batch, chunks);
    for (auto c = chunks.rbegin(); c != chunks.rend(); ++c) {
      const int32_t block = newBlock(0, upperBound_);
      for (const Ranked& r : *c) place(block, r.key, r.rank);
      d0_.push_back(block);
    }
    ops_.insert += batch.size();
    return batch.size();
  }

  PullResult pull() {
    dropEmptyFront();
    std::vector<int32_t> candidates;
    const int64_t nextD0 = gather(d0_, static_cast<int64_t>(d0_.size()) - 1, -1, candidates);
    const int64_t nextD1 = gather(d1_, 0, 1, candidates);

    PullResult result;
    std::vector<int32_t> chosen;
    if (static_cast<int64_t>(count_) <= capacity_) {
      chosen = candidates;
      result.separator = upperBound_;
    } else {
      auto byRank = [&](int32_t a, int32_t b) { return compareRanks(entries_[a].rank, entries_[b].rank); };
      const PathKey threshold =
          entries_[selectKth(candidates, static_cast<std::size_t>(capacity_ - 1), byRank)].rank;
      std::optional<PathKey> nextBest;
      for (int32_t e : candidates) {
        if (compareRanks(entries_[e].rank, threshold) <= 0) chosen.push_back(e);
        else if (!nextBest || compareRanks(entries_[e].rank, *nextBest) < 0) nextBest = entries_[e].rank;
      }
      // Both block minima are evaluated before either is compared, as in the
      // TS array literal.
      const std::optional<PathKey> restD0 = blockMin(d0_, nextD0, -1);
      const std::optional<PathKey> restD1 = blockMin(d1_, nextD1, 1);
      for (const auto& rest : {restD0, restD1}) {
        if (rest && (!nextBest || compareRanks(*rest, *nextBest) < 0)) nextBest = rest;
      }
      result.separator = nextBest ? *nextBest : upperBound_;
    }

    ops_.extract += chosen.size();
    result.items.reserve(chosen.size());
    for (int32_t e : chosen) result.items.push_back({entries_[e].key, entries_[e].rank});
    for (int32_t e : chosen) remove(e);
    dropEmptyFront();
    return result;
  }

 private:
  struct Entry {
    int32_t key;
    PathKey rank;
    int32_t block;
    int32_t slot;
  };
  struct Block {
    int zone;  // 0: D0 (batch-prepended), 1: D1 (inserted)
    PathKey bound;
    std::vector<int32_t> items;  // entry indices, unsorted
  };

  int64_t capacity_;
  PathKey upperBound_;
  OpCounts& ops_;
  std::vector<int32_t>& entryOf_;
  std::vector<Entry> entries_;
  std::vector<Block> blocks_;
  std::vector<int32_t> d0_;  // stack of block ids; back = front of the queue
  std::vector<int32_t> d1_;  // block ids by strictly increasing bound
  std::size_t count_ = 0;

  int compareRanks(const PathKey& a, const PathKey& b) {
    ops_.compare++;
    return compareKeys(a, b);
  }

  int32_t newBlock(int zone, const PathKey& bound) {
    blocks_.push_back({zone, bound, {}});
    return static_cast<int32_t>(blocks_.size() - 1);
  }

  std::size_t blockFor(const PathKey& rank) {
    std::size_t lo = 0;
    std::size_t hi = d1_.size() - 1;
    while (lo < hi) {
      const std::size_t mid = (lo + hi) >> 1;
      if (compareRanks(rank, blocks_[d1_[mid]].bound) <= 0) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }

  void place(int32_t block, int32_t key, const PathKey& rank) {
    Block& b = blocks_[block];
    entries_.push_back({key, rank, block, static_cast<int32_t>(b.items.size())});
    const auto e = static_cast<int32_t>(entries_.size() - 1);
    b.items.push_back(e);
    entryOf_[key] = e;
    count_++;
  }

  void remove(int32_t e) {
    Entry& entry = entries_[e];
    Block& b = blocks_[entry.block];
    const int32_t last = b.items.back();
    b.items.pop_back();
    if (last != e) {
      b.items[entry.slot] = last;
      entries_[last].slot = entry.slot;
    }
    entryOf_[entry.key] = -1;
    count_--;
    if (b.items.empty() && b.zone == 1) dropD1Block(entry.block);
  }

  void dropD1Block(int32_t block) {
    const std::size_t index = blockFor(blocks_[block].bound);
    if (d1_[index] != block || index == d1_.size() - 1) return;
    d1_.erase(d1_.begin() + static_cast<int64_t>(index));
    ops_.scan += d1_.size() - index;
  }

  void dropEmptyFront() {
    while (!d0_.empty() && blocks_[d0_.back()].items.empty()) {
      d0_.pop_back();
      ops_.scan++;
    }
  }

  void split(std::size_t index) {
    const int32_t old = d1_[index];
    const std::vector<int32_t> items = blocks_[old].items;
    const PathKey oldBound = blocks_[old].bound;
    const std::size_t middle = (items.size() + 1) / 2;
    auto byRank = [&](int32_t a, int32_t b) { return compareRanks(entries_[a].rank, entries_[b].rank); };
    const PathKey threshold = entries_[selectKth(items, middle - 1, byRank)].rank;
    const int32_t low = newBlock(1, threshold);
    const int32_t high = newBlock(1, oldBound);
    for (int32_t e : items) {
      const int32_t into = compareRanks(entries_[e].rank, threshold) <= 0 ? low : high;
      entries_[e].block = into;
      entries_[e].slot = static_cast<int32_t>(blocks_[into].items.size());
      blocks_[into].items.push_back(e);
    }
    blocks_[old].items.clear();
    ops_.scan += items.size();
    d1_[index] = low;
    d1_.insert(d1_.begin() + static_cast<int64_t>(index) + 1, high);
    ops_.scan += d1_.size() - index;
  }

  void chunk(const std::vector<Ranked>& batch, std::vector<std::vector<Ranked>>& out) {
    const int64_t half = std::max<int64_t>(1, (capacity_ + 1) / 2);
    if (static_cast<int64_t>(batch.size()) <= half) {
      out.push_back(batch);
      return;
    }
    const std::size_t middle = (batch.size() + 1) / 2;
    auto byRank = [&](const Ranked& a, const Ranked& b) { return compareRanks(a.rank, b.rank); };
    const PathKey threshold = selectKth(batch, middle - 1, byRank).rank;
    std::vector<Ranked> low, high;
    for (const Ranked& item : batch) (compareRanks(item.rank, threshold) <= 0 ? low : high).push_back(item);
    chunk(low, out);
    chunk(high, out);
  }

  /// Walks blocks until ≥ M items are gathered; returns the first block index not walked.
  int64_t gather(const std::vector<int32_t>& blocks, int64_t start, int step, std::vector<int32_t>& into) {
    std::size_t gathered = 0;
    int64_t i = start;
    for (; i >= 0 && i < static_cast<int64_t>(blocks.size()); i += step) {
      const Block& b = blocks_[blocks[i]];
      ops_.scan += std::max<std::size_t>(1, b.items.size());
      into.insert(into.end(), b.items.begin(), b.items.end());
      gathered += b.items.size();
      if (static_cast<int64_t>(gathered) >= capacity_) {
        i += step;
        break;
      }
    }
    return i;
  }

  std::optional<PathKey> blockMin(const std::vector<int32_t>& blocks, int64_t start, int step) {
    for (int64_t i = start; i >= 0 && i < static_cast<int64_t>(blocks.size()); i += step) {
      const Block& b = blocks_[blocks[i]];
      if (b.items.empty()) {
        ops_.scan++;
        continue;
      }
      PathKey min = entries_[b.items[0]].rank;
      for (std::size_t j = 1; j < b.items.size(); ++j)
        if (compareRanks(entries_[b.items[j]].rank, min) < 0) min = entries_[b.items[j]].rank;
      return min;
    }
    return std::nullopt;
  }
};

}  // namespace bmssp
