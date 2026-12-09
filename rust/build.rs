use std::fs;
use std::path::Path;

fn main() {
    for dir in ["../dist", "../docs", "assets/face-models"] {
        let path = Path::new(dir);
        if !path.exists() {
            let _ = fs::create_dir_all(path);
        }
        println!("cargo:rerun-if-changed={dir}");
    }
}
