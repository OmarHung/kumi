#!/bin/bash
# 發行腳本共用的檢查。只被 source，不單獨執行。相容 macOS 的 bash 3.2。

# 版本號：主.次.修，每段是不以 0 開頭的十進位數字（0 本身可以）。和 api 的 UpgradeRules 同一個規則。
readonly RELEASE_VERSION_PATTERN='^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'

release_die() {
  echo "錯誤：$*" >&2
  exit 1
}

is_release_version() {
  [[ "$1" =~ $RELEASE_VERSION_PATTERN ]]
}

# 比較兩個版本：第一個比第二個新時回傳 0。
version_is_newer() {
  local a_major a_minor a_patch b_major b_minor b_patch
  IFS=. read -r a_major a_minor a_patch <<<"$1"
  IFS=. read -r b_major b_minor b_patch <<<"$2"
  # 10# 避免被當成八進位；格式已經檢查過，沒有前導的 0。
  if ((10#$a_major != 10#$b_major)); then ((10#$a_major > 10#$b_major)); return; fi
  if ((10#$a_minor != 10#$b_minor)); then ((10#$a_minor > 10#$b_minor)); return; fi
  ((10#$a_patch > 10#$b_patch))
}
