use std::env;
use std::fs;
use std::path::Path;

fn parse_pe_version(raw: &str) -> u64 {
    let base = raw.split('-').next().unwrap_or(raw);
    let mut parts = base.split('.').map(|p| p.parse::<u64>().unwrap_or(0));
    let major = parts.next().unwrap_or(0) & 0xffff;
    let minor = parts.next().unwrap_or(0) & 0xffff;
    let patch = parts.next().unwrap_or(0) & 0xffff;
    (major << 48) | (minor << 32) | (patch << 16)
}

fn main() {
    for dir in ["../dist", "../docs", "assets/face-models"] {
        let path = Path::new(dir);
        if !path.exists() {
            let _ = fs::create_dir_all(path);
        }
        println!("cargo:rerun-if-changed={dir}");
    }

    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-changed=Cargo.toml");
    println!("cargo:rerun-if-changed=assets/huduma-hub.ico");
    println!("cargo:rerun-if-changed=assets/huduma-hub.png");

    let target = env::var("TARGET").unwrap_or_else(|_| "unknown".to_string());
    let profile = env::var("PROFILE").unwrap_or_else(|_| "unknown".to_string());
    let host = env::var("HOST").unwrap_or_else(|_| "unknown".to_string());
    println!("cargo:rustc-env=HUDUMA_BUILD_TARGET={target}");
    println!("cargo:rustc-env=HUDUMA_BUILD_PROFILE={profile}");
    println!("cargo:rustc-env=HUDUMA_BUILD_HOST={host}");

    if env::var_os("CARGO_CFG_WINDOWS").is_some() {
        let pkg_version = env!("CARGO_PKG_VERSION");
        let packed_ver = parse_pe_version(pkg_version);
        let base_ver = pkg_version.split('-').next().unwrap_or(pkg_version);
        let win_ver_str = format!("{base_ver}.0");

        let mut res = winresource::WindowsResource::new();
        res.set_icon("assets/huduma-hub.ico")
            .set("ProductName", "Huduma Hub")
            .set(
                "FileDescription",
                "Huduma Hub — Self-Hostable Citizen Service Server",
            )
            .set("CompanyName", "Huduma Hub")
            .set(
                "LegalCopyright",
                "Copyright (c) 2026 Huduma Hub. All rights reserved.",
            )
            .set("OriginalFilename", "huduma-hub.exe")
            .set("InternalName", "huduma-hub")
            .set("FileVersion", &win_ver_str)
            .set("ProductVersion", pkg_version)
            .set(
                "Comments",
                "Publisher: Huduma Hub | Contact: imranmat254@gmail.com",
            )
            .set_version_info(winresource::VersionInfo::FILEVERSION, packed_ver)
            .set_version_info(winresource::VersionInfo::PRODUCTVERSION, packed_ver);

        if let Err(err) = res.compile() {
            panic!("Failed to compile Windows PE icon & version resources: {err}");
        }
    }
}
