import * as monaco from "monaco-editor/esm/vs/editor/editor.api";

interface SnippetDefinition {
  label: string;
  insertText: string;
  detail: string;
  documentation: string;
}

const LANGUAGE_SNIPPETS: Record<string, SnippetDefinition[]> = {
  java: [
    {
      label: "sout",
      insertText: "System.out.println($0);",
      detail: "System.out.println();",
      documentation: "Prints a line to standard output",
    },
    {
      label: "souf",
      insertText: 'System.out.printf("$0");',
      detail: 'System.out.printf("");',
      documentation: "Prints formatted output to standard output",
    },
    {
      label: "serr",
      insertText: "System.err.println($0);",
      detail: "System.err.println();",
      documentation: "Prints a line to standard error",
    },
    {
      label: "psvm",
      insertText: "public static void main(String[] args) {\n\t$0\n}",
      detail: "public static void main(String[] args)",
      documentation: "Main method declaration",
    },
    {
      label: "fori",
      insertText: "for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n\t$0\n}",
      detail: "for (int i = 0; i < n; i++)",
      documentation: "Standard indexed for loop",
    },
    {
      label: "forr",
      insertText: "for (int ${1:i} = ${2:n} - 1; ${1:i} >= 0; ${1:i}--) {\n\t$0\n}",
      detail: "for (int i = n - 1; i >= 0; i--)",
      documentation: "Reverse indexed for loop",
    },
    {
      label: "fore",
      insertText: "for (${1:int} ${2:x} : ${3:arr}) {\n\t$0\n}",
      detail: "for (type x : collection)",
      documentation: "Enhanced for-each loop",
    },
    {
      label: "sc",
      insertText: "Scanner ${1:sc} = new Scanner(System.in);\n$0",
      detail: "Scanner sc = new Scanner(System.in);",
      documentation: "Create a Scanner reading from standard input",
    },
    {
      label: "fastio",
      insertText:
        "BufferedReader br = new BufferedReader(new InputStreamReader(System.in));\nStringTokenizer st;\n$0",
      detail: "BufferedReader + StringTokenizer",
      documentation: "Fast input setup for competitive programming",
    },
    {
      label: "sb",
      insertText: "StringBuilder ${1:sb} = new StringBuilder();\n$0",
      detail: "StringBuilder sb = new StringBuilder();",
      documentation: "Create a StringBuilder for fast output",
    },
    {
      label: "hm",
      insertText: "HashMap<${1:Integer}, ${2:Integer}> ${3:map} = new HashMap<>();$0",
      detail: "HashMap<K, V> map = new HashMap<>();",
      documentation: "Create a HashMap",
    },
    {
      label: "al",
      insertText: "ArrayList<${1:Integer}> ${2:list} = new ArrayList<>();$0",
      detail: "ArrayList<T> list = new ArrayList<>();",
      documentation: "Create an ArrayList",
    },
    {
      label: "pq",
      insertText: "PriorityQueue<${1:Integer}> ${2:pq} = new PriorityQueue<>();$0",
      detail: "PriorityQueue<T> pq = new PriorityQueue<>();",
      documentation: "Create a min-heap PriorityQueue",
    },
    {
      label: "sort",
      insertText: "Arrays.sort(${1:arr});$0",
      detail: "Arrays.sort(arr);",
      documentation: "Sort an array in ascending order",
    },
  ],

  cpp: [
    {
      label: "main",
      insertText: "int main() {\n\t$0\n\treturn 0;\n}",
      detail: "int main() { ... }",
      documentation: "Main function entry point",
    },
    {
      label: "fastio",
      insertText: "ios_base::sync_with_stdio(false);\ncin.tie(NULL);\n$0",
      detail: "Fast C++ I/O",
      documentation: "Disable sync with stdio and untie cin",
    },
    {
      label: "cout",
      insertText: 'cout << $0 << "\\\\n";',
      detail: 'cout << ... << "\\n";',
      documentation: "Print output with newline",
    },
    {
      label: "cin",
      insertText: "cin >> $0;",
      detail: "cin >> ...;",
      documentation: "Read input from standard input",
    },
    {
      label: "fori",
      insertText: "for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n\t$0\n}",
      detail: "for (int i = 0; i < n; i++)",
      documentation: "Standard indexed for loop",
    },
    {
      label: "forr",
      insertText: "for (int ${1:i} = ${2:n} - 1; ${1:i} >= 0; ${1:i}--) {\n\t$0\n}",
      detail: "for (int i = n - 1; i >= 0; i--)",
      documentation: "Reverse indexed for loop",
    },
    {
      label: "fore",
      insertText: "for (auto& ${1:x} : ${2:v}) {\n\t$0\n}",
      detail: "for (auto& x : v)",
      documentation: "Range-based for loop",
    },
    {
      label: "vec",
      insertText: "vector<${1:int}> ${2:v}(${3:n});$0",
      detail: "vector<int> v(n);",
      documentation: "Declare a vector",
    },
    {
      label: "vll",
      insertText: "vector<long long> ${1:v}(${2:n});$0",
      detail: "vector<long long> v(n);",
      documentation: "Declare a vector of long long",
    },
    {
      label: "pb",
      insertText: "push_back($0);",
      detail: "push_back(...);",
      documentation: "Append an element to a vector (use after dot, e.g. v.pb)",
    },
    {
      label: "all",
      insertText: "${1:v}.begin(), ${1:v}.end()$0",
      detail: "v.begin(), v.end()",
      documentation: "Iterator range for full container",
    },
    {
      label: "sortv",
      insertText: "sort(${1:v}.begin(), ${1:v}.end());$0",
      detail: "sort(v.begin(), v.end());",
      documentation: "Sort a container in ascending order",
    },
    {
      label: "umap",
      insertText: "unordered_map<${1:int}, ${2:int}> ${3:mp};$0",
      detail: "unordered_map<K, V> mp;",
      documentation: "Declare an unordered_map",
    },
    {
      label: "pq",
      insertText: "priority_queue<${1:int}> ${2:pq};$0",
      detail: "priority_queue<int> pq;",
      documentation: "Declare a max-heap priority_queue",
    },
  ],

  python: [
    {
      label: "fastio",
      insertText: "import sys\ninput = sys.stdin.readline\n$0",
      detail: "Fast Python I/O",
      documentation: "Use sys.stdin.readline for faster input",
    },
    {
      label: "inp",
      insertText: "int(input())$0",
      detail: "int(input())",
      documentation: "Read a single integer",
    },
    {
      label: "inps",
      insertText: "list(map(int, input().split()))$0",
      detail: "list(map(int, input().split()))",
      documentation: "Read a list of space-separated integers",
    },
    {
      label: "mapi",
      insertText: "map(int, input().split())$0",
      detail: "map(int, input().split())",
      documentation: "Unpack multiple space-separated integers",
    },
    {
      label: "fori",
      insertText: "for ${1:i} in range(${2:n}):\n\t$0",
      detail: "for i in range(n):",
      documentation: "Standard range loop",
    },
    {
      label: "forr",
      insertText: "for ${1:i} in range(${2:n} - 1, -1, -1):\n\t$0",
      detail: "for i in range(n - 1, -1, -1):",
      documentation: "Reverse range loop",
    },
    {
      label: "tcase",
      insertText: "for _ in range(int(input())):\n\t$0",
      detail: "for _ in range(int(input())):",
      documentation: "Loop over multiple test cases",
    },
    {
      label: "solve",
      insertText: "def solve():\n\t$0",
      detail: "def solve():",
      documentation: "Define a solve function",
    },
    {
      label: "printa",
      insertText: "print(*$0)",
      detail: "print(*arr)",
      documentation: "Print iterable elements space-separated",
    },
    {
      label: "ifmain",
      insertText: 'if __name__ == "__main__":\n\t${1:solve()}$0',
      detail: 'if __name__ == "__main__":',
      documentation: "Standard Python entry point guard",
    },
  ],

  javascript: [
    {
      label: "clg",
      insertText: "console.log($0);",
      detail: "console.log();",
      documentation: "Log output to console",
    },
    {
      label: "fori",
      insertText: "for (let ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n\t$0\n}",
      detail: "for (let i = 0; i < n; i++)",
      documentation: "Standard indexed for loop",
    },
  ],

  kotlin: [
    {
      label: "println",
      insertText: "println($0)",
      detail: "println()",
      documentation: "Print a line to standard output",
    },
    {
      label: "main",
      insertText: "fun main() {\n\t$0\n}",
      detail: "fun main()",
      documentation: "Main function entry point",
    },
    {
      label: "fori",
      insertText: "for (${1:i} in 0 until ${2:n}) {\n\t$0\n}",
      detail: "for (i in 0 until n)",
      documentation: "Standard range loop",
    },
  ],

  go: [
    {
      label: "fmtp",
      insertText: "fmt.Println($0)",
      detail: "fmt.Println()",
      documentation: "Print a line to standard output",
    },
    {
      label: "fori",
      insertText: "for ${1:i} := 0; ${1:i} < ${2:n}; ${1:i}++ {\n\t$0\n}",
      detail: "for i := 0; i < n; i++",
      documentation: "Standard indexed for loop",
    },
  ],

  rust: [
    {
      label: "pln",
      insertText: 'println!("{}", $0);',
      detail: 'println!("{}", ...);',
      documentation: "Print formatted line to standard output",
    },
    {
      label: "fori",
      insertText: "for ${1:i} in 0..${2:n} {\n\t$0\n}",
      detail: "for i in 0..n",
      documentation: "Standard range loop",
    },
  ],

  ruby: [
    {
      label: "puts",
      insertText: "puts $0",
      detail: "puts ...",
      documentation: "Print a line to standard output",
    },
    {
      label: "times",
      insertText: "${1:n}.times do |${2:i}|\n\t$0\nend",
      detail: "n.times do |i| ... end",
      documentation: "Indexed repeat loop",
    },
  ],
};

let snippetsRegistered = false;

export const registerCodeSnippets = () => {
  if (snippetsRegistered) return;
  snippetsRegistered = true;

  for (const [languageId, snippets] of Object.entries(LANGUAGE_SNIPPETS)) {
    monaco.languages.registerCompletionItemProvider(languageId, {
      provideCompletionItems: (model, position) => {
        const word = model.getWordUntilPosition(position);
        const range: monaco.IRange = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };

        const suggestions: monaco.languages.CompletionItem[] = snippets.map((snippet) => ({
          label: snippet.label,
          kind: monaco.languages.CompletionItemKind.Snippet,
          insertText: snippet.insertText,
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          detail: snippet.detail,
          documentation: snippet.documentation,
          range,
        }));

        return { suggestions };
      },
    });
  }
};
