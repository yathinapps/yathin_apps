# Yathin OS Terminal: shows your coding language in the prompt and a one-line tip.
# Sourced by login shells (profile.d) and by every interactive bash (/etc/bash.bashrc).
# Turn the tip off with:  touch ~/.config/yathin/no-tip
[ -n "${BASH_VERSION:-}" ] || return 0 2>/dev/null
case $- in *i*) ;; *) return 0 ;; esac
[ -n "${__YATHIN_TERM:-}" ] && return 0
__YATHIN_TERM=1

__yathin_prompt() {
  local f="${XDG_CONFIG_HOME:-$HOME/.config}/yathin/lang" l=python
  [ -r "$f" ] && read -r l < "$f"
  l="${l//[^a-z+#]/}"
  [ -n "${__YATHIN_PS1_BASE+x}" ] || __YATHIN_PS1_BASE="$PS1"
  # ~/.bashrc (or a venv) may set PS1 after us: take that as the new base
  case "$PS1" in "${__YATHIN_PS1_LAST:-}") ;; *) __YATHIN_PS1_BASE="$PS1" ;; esac
  PS1="\[\e[1;35m\](${l:-python})\[\e[0m\] $__YATHIN_PS1_BASE"
  __YATHIN_PS1_LAST="$PS1"
}
case ";${PROMPT_COMMAND:-};" in
  *";__yathin_prompt;"*) ;;
  *) PROMPT_COMMAND="__yathin_prompt${PROMPT_COMMAND:+;$PROMPT_COMMAND}" ;;
esac

if [ -t 1 ] && [ ! -e "${XDG_CONFIG_HOME:-$HOME/.config}/yathin/no-tip" ] && command -v yathin >/dev/null 2>&1; then
  printf '\033[2m%s\033[0m\n' "Type 'yathin lang' to switch coding language, 'yathin ai' for help"
fi
