cmake_minimum_required(VERSION 3.20)
project(bmssp_bench LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()

add_executable(run-dimacs run_dimacs.cpp)
add_executable(bmssp-bench src/main.cpp)
target_compile_options(bmssp-bench PRIVATE -Wall -Wextra -Wpedantic)

if(MINGW)
  # A self-contained .exe: no libstdc++/libgcc DLLs needed at run time.
  target_link_options(run-dimacs PRIVATE -static)
  target_link_options(bmssp-bench PRIVATE -static)
endif()

include(CTest)
if(BUILD_TESTING)
  add_executable(bmssp-fast-test test/fast_test.cpp)
  if(MINGW)
    target_link_options(bmssp-fast-test PRIVATE -static)
  endif()
  add_test(NAME fast-bmssp-distances COMMAND bmssp-fast-test)
endif()
