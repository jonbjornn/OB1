#include "../feed_state.h"
#include <cassert>
#include <iostream>
int main() {
  ob1::FeedState state;
  assert(!state.open(0)); assert(!state.can_older()); state.newer(); state.older(); assert(state.page==0);
  std::vector<ob1::Capture> rows;
  for(int i=0;i<5;i++) rows.push_back({std::to_string(i),"Title","Content","OB1","Sep 24",false});
  state.commit(rows,1000); assert(state.counter()=="1-3 of 5");
  state.older(); assert(state.counter()=="4-5 of 5"); assert(!state.exists(2)); assert(!state.can_older());
  assert(state.open(0)); assert(state.selected.id=="3");
  state.fail("Connection failed"); assert(state.items.size()==5); assert(state.status(true,2000)=="Stale");
  state.commit({rows[0]},3000); assert(state.page==0); assert(state.selected.id=="3");
  assert(state.status(false,4000)=="Offline"); assert(state.status(true,125001)=="Stale");
  state.commit({},5000); assert(state.has_data); assert(state.counter()=="0 captures"); assert(!state.open(0));
  state.commit(rows,UINT32_MAX-500); assert(state.age(499)=="just now");
  state.selected.truncated=true; assert(state.detail_text().find("Preview ends")!=std::string::npos);
  std::cout<<"Feed state checks passed\n";
}
