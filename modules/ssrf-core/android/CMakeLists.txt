# AI-generated (Claude)
#
# Builds the native side of the dive computer download for Android: the same C++ and the
# same vendored libdivecomputer the podspec compiles for iOS, plus the JNI entry point in
# src/main/cpp. The Gradle build (build.gradle) drives this per ABI.

cmake_minimum_required(VERSION 3.22)
project(ssrfcore C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

get_filename_component(DC "${CMAKE_CURRENT_SOURCE_DIR}/../dc" ABSOLUTE)

# dc/generated is materialized by scripts/vendor-libdc.mjs (the config plugin runs it at
# prebuild). Fail loudly rather than building a module without libdivecomputer.
if(NOT EXISTS "${DC}/generated/libdivecomputer")
  message(FATAL_ERROR "ssrf-core: dc/generated is missing - run `node modules/ssrf-core/scripts/vendor-libdc.mjs`")
endif()

# CONFIGURE_DEPENDS so a new file is picked up without wiping the CMake cache. dc/host is
# for the tests and stays out.
file(GLOB SOURCES CONFIGURE_DEPENDS "${DC}/*.cpp" "${DC}/generated/libdivecomputer/src/*.c")

add_library(ssrfcore SHARED ${SOURCES} src/main/cpp/ssrfcore-jni.cpp)

target_include_directories(ssrfcore PRIVATE "${DC}" "${DC}/generated" "${DC}/third_party")

target_compile_options(ssrfcore PRIVATE
  # libdivecomputer's sources pick up the config.h vendor-libdc.mjs writes.
  $<$<COMPILE_LANGUAGE:C>:-DHAVE_CONFIG_H=1>
)

target_link_libraries(ssrfcore PRIVATE m log)

# 16 KB page alignment, required for apps targeting Android 15+ on Play.
target_link_options(ssrfcore PRIVATE "-Wl,-z,max-page-size=16384")
