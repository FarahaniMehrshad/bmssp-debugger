cmake_minimum_required(VERSION 3.20)
project(bmssp_bench LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()

add_executable(bmssp-bench src/main.cpp)
target_compile_options(bmssp-bench PRIVATE -Wall -Wextra -Wpedantic)

if(MINGW)
  # A self-contained .exe: no libstdc++/libgcc DLLs needed at run time.
  target_link_options(bmssp-bench PRIVATE -static)
endif()
