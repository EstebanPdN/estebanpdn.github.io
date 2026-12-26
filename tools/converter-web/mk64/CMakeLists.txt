# The Mario Kart 64 desktop extractor (Torch), compiled for the browser.
#   emcmake cmake -S tools/converter-web/mk64 -B BUILD -G Ninja -DCMAKE_BUILD_TYPE=Release -DEXTRACTOR=.../platform/desktop/extractor/native
cmake_minimum_required(VERSION 3.24)
project(MK64ExtractorWeb LANGUAGES C CXX)
set(CMAKE_HAVE_LIBC_PTHREAD 1 CACHE INTERNAL "")
# Torch replaces CMAKE_CXX_FLAGS, so these are options of the directory.
add_compile_options(-fwasm-exceptions "$<$<COMPILE_LANGUAGE:CXX>:SHELL:-include cstdlib>")
add_link_options(-fwasm-exceptions -sALLOW_MEMORY_GROWTH -sMAXIMUM_MEMORY=4GB -sSTACK_SIZE=4MB
  -sMODULARIZE -sEXPORT_ES6 -sEXPORTED_RUNTIME_METHODS=FS,callMain -sINVOKE_RUN=0 -sEXIT_RUNTIME=0
  -sENVIRONMENT=worker,node -sFORCE_FILESYSTEM -sDYNAMIC_EXECUTION=0)
add_subdirectory("${EXTRACTOR}" extractor)
# Torch's own browser entry point defines the same globals as the extractor.
get_target_property(torch_sources torch SOURCES)
list(FILTER torch_sources EXCLUDE REGEX "/web\\.cpp$")
set_property(TARGET torch PROPERTY SOURCES "${torch_sources}")
# In a browser Torch waits for the page to call Process(); the extractor does not.
set(companion_file "${CMAKE_CURRENT_BINARY_DIR}/extractor/Companion.cpp")
file(READ "${companion_file}" companion)
string(REPLACE "#ifndef __EMSCRIPTEN__ // We call this manually" "#if 1" patched "${companion}")
if(patched STREQUAL companion)
  message(FATAL_ERROR "Torch changed; review the browser call of Process()")
endif()
file(WRITE "${companion_file}" "${patched}")
