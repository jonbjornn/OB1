#pragma once
#include <algorithm>
#include <cstdint>
#include <string>
#include <vector>

namespace ob1 {
struct Capture {
  std::string id, title, text, source, date_label;
  bool truncated{false};
};

struct FeedState {
  std::vector<Capture> items;
  Capture selected;  // Snapshot stays stable while a newer feed arrives.
  size_t page{0};
  bool ready{false}, has_data{false}, loading{false};
  uint32_t last_success{0};
  std::string error;

  void commit(std::vector<Capture> next, uint32_t now) {
    if (next.size() > 5) next.resize(5);
    items = std::move(next);
    page = std::min(page, items.empty() ? size_t(0) : (items.size() - 1) / 3);
    has_data = true; loading = false; error.clear(); last_success = now;
  }
  void fail(const std::string &reason) { error = reason; loading = false; }
  bool exists(size_t row) const { return page * 3 + row < items.size(); }
  bool open(size_t row) {
    if (!exists(row)) return false;
    selected = items[page * 3 + row]; return true;
  }
  bool can_newer() const { return page > 0; }
  bool can_older() const { return (page + 1) * 3 < items.size(); }
  void newer() { if (can_newer()) --page; }
  void older() { if (can_older()) ++page; }
  std::string title(size_t row) const {
    if (exists(row)) return items[page * 3 + row].title;
    if (row == 0) return has_data ? "No captures yet" : "Waiting for OB1";
    return "";
  }
  std::string meta(size_t row) const {
    if (exists(row)) { const auto &item = items[page * 3 + row]; return item.source + " · " + item.date_label; }
    if (row == 0 && !has_data) return "Wi-Fi setup: OB1 Screen Setup";
    return "";
  }
  std::string counter() const {
    if (items.empty()) return "0 captures";
    return std::to_string(page*3+1) + "-" + std::to_string(std::min(page*3+3,items.size())) + " of " + std::to_string(items.size());
  }
  std::string age(uint32_t now) const {
    const uint32_t seconds = (now - last_success) / 1000;
    if (seconds < 60) return "just now";
    if (seconds < 3600) return std::to_string(seconds/60) + "m ago";
    return std::to_string(seconds/3600) + "h ago";
  }
  std::string status(bool wifi, uint32_t now) const {
    if (!wifi) return "Offline";
    if (loading) return "Refreshing";
    if (!error.empty() || (has_data && now - last_success > 120000)) return "Stale";
    return has_data ? "Connected" : "Starting";
  }
  std::string sync_line(bool wifi, uint32_t now) const {
    if (loading) return "Fetching recent captures...";
    if (!wifi) return has_data ? "Offline · updated " + age(now) : "Join setup Wi-Fi, then open 192.168.4.1";
    if (!error.empty()) return has_data ? error + " · updated " + age(now) : error;
    return has_data ? "Updated " + age(now) : "Waiting for clock and first refresh";
  }
  std::string detail_text() const {
    return selected.text + (selected.truncated ? "\n\n[Preview ends here. Full capture is in OB1.]" : "");
  }
};
inline FeedState feed;
}  // namespace ob1
