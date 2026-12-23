/**
 * Starting code per editor language, used until the user saves a template of their own.
 * Each solves one test. A commented line reads the test count, for problems with many tests.
 * `$0` marks where the caret starts.
 * This module has no imports, so `node --test` loads it.
 */
export const DEFAULT_TEMPLATES: Readonly<Record<string, string>> = Object.freeze({
  cpp: `#include <bits/stdc++.h>
using namespace std;

void solve() {
    $0
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int t = 1;
    // cin >> t;
    while (t--) {
        solve();
    }
    return 0;
}
`,
  java: `import java.io.*;
import java.util.*;

public class Main {
    public static void main(String[] args) throws IOException {
        BufferedReader reader = new BufferedReader(new InputStreamReader(System.in));
        StringBuilder output = new StringBuilder();
        int t = 1;
        // t = Integer.parseInt(reader.readLine().trim());
        while (t-- > 0) {
            $0
        }
        System.out.print(output);
    }
}
`,
  python: `import sys

input = sys.stdin.readline


def solve():
    $0


t = 1
# t = int(input())
for _ in range(t):
    solve()
`,
  pypy: `import sys

input = sys.stdin.readline


def solve():
    $0


t = 1
# t = int(input())
for _ in range(t):
    solve()
`,
  javascript: `const lines = require("fs").readFileSync(0, "utf8").split("\\n");
let lineIndex = 0;
const readLine = () => lines[lineIndex++];

let t = 1;
// t = Number(readLine());
for (let test = 0; test < t; test++) {
  $0
}
`,
  kotlin: `fun main() {
    var t = 1
    // t = readln().trim().toInt()
    repeat(t) {
        $0
    }
}
`,
  go: `package main

import (
	"bufio"
	"fmt"
	"os"
)

func solve(reader *bufio.Reader, writer *bufio.Writer) {
	$0
}

func main() {
	reader := bufio.NewReader(os.Stdin)
	writer := bufio.NewWriter(os.Stdout)
	defer writer.Flush()

	t := 1
	// fmt.Fscan(reader, &t)
	for ; t > 0; t-- {
		solve(reader, writer)
	}
}
`,
  rust: `use std::io::{self, Read, Write};

fn main() {
    let mut input = String::new();
    io::stdin().read_to_string(&mut input).unwrap();
    let mut tokens = input.split_ascii_whitespace();
    let mut output = String::new();
    let t: usize = 1;
    // let t: usize = tokens.next().unwrap().parse().unwrap();
    for _ in 0..t {
        $0
    }
    io::stdout().write_all(output.as_bytes()).unwrap();
}
`,
  ruby: `t = 1
# t = gets.to_i
t.times do
  $0
end
`,
});

/**
 * Returns the template of a language: the saved one, else the default, else an empty string.
 *
 * @param {Record<string, string>} savedTemplates - Saved templates by editor language.
 * @param {string} language - An editor language value, such as `cpp`.
 */
export const resolveTemplate = (savedTemplates: Record<string, string>, language: string) =>
  savedTemplates[language] ?? DEFAULT_TEMPLATES[language] ?? "";

/**
 * Reads saved templates from their stored JSON, and moves a template saved before templates
 * were kept per language into `legacyLanguage`. A broken value reads as no templates.
 *
 * @param {string | null} storedValue - The stored JSON of templates by language.
 * @param {string | null} legacyTemplate - The single template saved before, if any.
 * @param {string} legacyLanguage - The language that the single template belongs to.
 */
export const readSavedTemplates = (
  storedValue: string | null,
  legacyTemplate: string | null,
  legacyLanguage: string
): Record<string, string> => {
  let savedTemplates: Record<string, string> = {};
  try {
    const parsedValue = JSON.parse(storedValue ?? "null");
    if (parsedValue && typeof parsedValue === "object" && !Array.isArray(parsedValue)) {
      savedTemplates = Object.fromEntries(
        Object.entries(parsedValue).filter(([, template]) => typeof template === "string")
      ) as Record<string, string>;
    }
  } catch {
    savedTemplates = {};
  }
  if (legacyTemplate && !(legacyLanguage in savedTemplates)) {
    savedTemplates = { ...savedTemplates, [legacyLanguage]: legacyTemplate };
  }
  return savedTemplates;
};
