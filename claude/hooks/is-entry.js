import { realpathSync } from "fs";
import { fileURLToPath } from "url";

// ~/.claude may be a symlink, so compare real paths: argv[1] and
// import.meta.url can name the same file through different routes.
export function isEntry(metaUrl) {
  try {
    return (
      realpathSync(process.argv[1]) === realpathSync(fileURLToPath(metaUrl))
    );
  } catch {
    return false;
  }
}
