#!/bin/bash
# Builds the seven programs of the Twilight Princess 3D converter for the browser.
# usage: build.sh SOURCE TEX3DS LZ4 LIBCTRU WORK OUTPUT   (emcc on PATH)
#   SOURCE  twilight-princess-3d at f69f57f4, the commit of the desktop converter's programs
set -euo pipefail
SOURCE=$1 TEX3DS=$2 LZ4=$3 CTRU=$4 WORK=$5 OUTPUT=$6
TOOLS=$SOURCE/Tools/3ds NATIVE=$SOURCE/Source/platforms/3ds
mkdir -p "$WORK" "$OUTPUT"
JOBS=$(getconf _NPROCESSORS_ONLN)

# One thread does the work here, and groups of 64 MB fit a browser's memory. Neither changes the file.
sed -e 's|for (unsigned i = 0; i < threadLimit; ++i) threads.emplace_back(run);|run();|' \
    -e 's|(256u << 20)|(64u << 20)|' "$TOOLS/data_twilight.cpp" > "$TOOLS/data_twilight_web.cpp"
grep -q '^    run();' "$TOOLS/data_twilight_web.cpp" && grep -q '64u << 20' "$TOOLS/data_twilight_web.cpp"

for name in lz4 lz4hc; do cp "$LZ4/lib/$name.c" "$WORK/$name.c"; done

LINK="-fwasm-exceptions -sALLOW_MEMORY_GROWTH -sMAXIMUM_MEMORY=4GB -sSTACK_SIZE=4MB -sMODULARIZE -sEXPORT_ES6 -sENVIRONMENT=worker
  -sFORCE_FILESYSTEM -sEXIT_RUNTIME=0 -sINVOKE_RUN=0 -sEXPORTED_FUNCTIONS=_main,_fflush,_sbrk -lproxyfs.js
  -sEXPORTED_RUNTIME_METHODS=FS,PROXYFS,callMain,stackSave,stackRestore -sINCOMING_MODULE_JS_API=preRun,stdin,stdout,stderr,instantiateWasm,thisProgram"
STUBS="-I$NATIVE/tests/native_engine_stubs -I$NATIVE -I$CTRU/include"
RUNTIME="$NATIVE/runtime/texture_gx.cpp $NATIVE/runtime/gx_pica_material.cpp $NATIVE/runtime/resource_archive.cpp $NATIVE/runtime/data_file.cpp"

program() { # NAME FLAGS SOURCES…
  local name=$1 flags=$2 objects=() file
  shift 2
  mkdir -p "$WORK/$name"
  printf '%s\n' "$@" | xargs -P "$JOBS" -I{} sh -c 'case $1 in *.c) std=;; *) std=-std=c++20;; esac; emcc -fwasm-exceptions $std '"$flags"' -c "$1" -o "$2/$(basename "$1").o"' _ {} "$WORK/$name"
  for file in "$@"; do objects+=("$WORK/$name/$(basename "$file").o"); done
  em++ -O2 "${objects[@]}" $LINK -o "$OUTPUT/$name.mjs"
}
engine=("$NATIVE"/native/*.cpp)
program decode '-O2' "$TOOLS/compile_native_texture.cpp" "$NATIVE/runtime/texture_gx.cpp"
program inspect "-O2 -ffp-contract=off $STUBS" "${engine[@]}" $RUNTIME "$TOOLS/inspect_native_asset_pack.cpp"
program etc-encoder "-std=c++17 -O3 -DNDEBUG -I$TEX3DS/include -I$TEX3DS/source" "$TOOLS/texture_lab_etc_host.cpp"
program mesh_levels "-O3 -ffp-contract=off $STUBS" "$TOOLS/mesh_levels.cpp" "$NATIVE"/native/{asset_pack,pack,material_pack,texture_pack,model_plan,contracts}.cpp
program cook_models "-O2 -ffp-contract=off $STUBS" "$TOOLS/cook_models.cpp" "${engine[@]}" $RUNTIME
program image_bank_build '-O2' "$TOOLS"/{image_bank_build,disc_image}.cpp "$NATIVE"/native/{image_bank,image_pack}.cpp "$NATIVE"/runtime/{texture_gx,resource_archive}.cpp
program data_twilight "-O3 -I$NATIVE -I$LZ4/lib" "$TOOLS/data_twilight_web.cpp" "$NATIVE"/runtime/{data_file,resource_archive}.cpp "$NATIVE/native/game_source.cpp" "$WORK/lz4.c" "$WORK/lz4hc.c"
