#!/bin/bash
# AI-generated (Claude)
#
# Compiles the native side of the dive computer download (dc/, with the vendored
# libdivecomputer) for the macOS host, together with the simulated dive computer of
# dc/host. tests/harness/dc-host.ts runs the result.
#
#   ./scripts/build-dc-host.sh          into build/dc-host/
#   ./scripts/build-dc-host.sh --asan   with AddressSanitizer, into build/dc-asan/
#   ./scripts/build-dc-host.sh --tsan   with ThreadSanitizer, into build/dc-tsan/
#
# This is the only multi-threaded native code of the module. DC_HOST_BINARY runs the
# download tests against a sanitizer build.

set -euo pipefail

MODULE_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DC="$MODULE_ROOT/dc"
SDK="$(xcrun --sdk macosx --show-sdk-path)"

SANITIZE=()
BUILD="$MODULE_ROOT/build/dc-host"
case "${1:-}" in
--asan)
	SANITIZE=(-fsanitize=address,undefined -O1)
	BUILD="$MODULE_ROOT/build/dc-asan"
	;;
--tsan)
	SANITIZE=(-fsanitize=thread -O1)
	BUILD="$MODULE_ROOT/build/dc-tsan"
	;;
'') ;;
*)
	echo "usage: $0 [--asan | --tsan]" >&2
	exit 1
	;;
esac

node "$MODULE_ROOT/scripts/vendor-libdc.mjs"
mkdir -p "$BUILD"

COMMON=(
	-g -O0 -fno-omit-frame-pointer -isysroot "$SDK" -I"$DC/generated" -MMD
	# Last, so that the sanitizer build's -O1 overrides the -O0 above.
	${SANITIZE[@]+"${SANITIZE[@]}"}
)
CXXFLAGS=(-std=c++20 -Wall -Wextra -Wno-missing-field-initializers -isystem "$DC/third_party" "${COMMON[@]}")
# gnu11, not c11: libdivecomputer uses POSIX and BSD calls that strict C hides. Its
# warnings are upstream's business.
CFLAGS=(-std=gnu11 -DHAVE_CONFIG_H -w "${COMMON[@]}")

CCACHE=()
if command -v ccache >/dev/null; then CCACHE=(ccache); fi

# Whether the object is there and newer than all it was made of (the .d file of -MMD).
up_to_date() {
	local obj="$1" dep
	[[ -f "$obj" && -f "${obj%.o}.d" ]] || return 1
	for dep in $(sed -e 's/^[^:]*://' -e 's/\\$//' "${obj%.o}.d"); do
		[[ -f "$dep" && ! "$dep" -nt "$obj" ]] || return 1
	done
}

objects=()
pids=()
while IFS= read -r src; do
	name="${src#"$DC/"}"
	obj="$BUILD/${name//\//_}.o"
	objects+=("$obj")
	if up_to_date "$obj"; then continue; fi
	if [[ "$src" == *.c ]]; then
		${CCACHE[@]+"${CCACHE[@]}"} cc "${CFLAGS[@]}" -c "$src" -o "$obj" &
	else
		${CCACHE[@]+"${CCACHE[@]}"} c++ "${CXXFLAGS[@]}" -c "$src" -o "$obj" &
	fi
	pids+=("$!")
	# As many at a time as is good for a laptop; `wait -n` is not in macOS's bash.
	if ((${#pids[@]} >= 8)); then
		for pid in "${pids[@]}"; do wait "$pid"; done
		pids=()
	fi
done < <(find "$DC" \( -name '*.cpp' -o -name '*.c' \) -print | sort)
for pid in ${pids[@]+"${pids[@]}"}; do wait "$pid"; done

c++ "${objects[@]}" -isysroot "$SDK" ${SANITIZE[@]+"${SANITIZE[@]}"} -o "$BUILD/dc-host"
echo "[build-dc-host] linked $BUILD/dc-host"
