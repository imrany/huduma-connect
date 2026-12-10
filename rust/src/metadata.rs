use serde_json::{json, Value};
use std::path::Path;

use crate::crypto::sha256_hex;

pub const PRODUCT_NAME: &str = "Huduma Hub";
pub const PACKAGE_NAME: &str = env!("CARGO_PKG_NAME");
pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const PUBLISHER_NAME: &str = "Huduma Hub";
pub const PUBLISHER_EMAIL: &str = "imranmat254@gmail.com";
pub const LEGAL_COPYRIGHT: &str = "Copyright (c) 2026 Huduma Hub. All rights reserved.";
pub const DESCRIPTION: &str = env!("CARGO_PKG_DESCRIPTION");
pub const AUTHORS: &str = env!("CARGO_PKG_AUTHORS");
pub const BUILD_TARGET: &str = env!("HUDUMA_BUILD_TARGET");
pub const BUILD_PROFILE: &str = env!("HUDUMA_BUILD_PROFILE");
pub const BUILD_HOST: &str = env!("HUDUMA_BUILD_HOST");

pub const LOGO_ICO_BYTES: &[u8] = include_bytes!("../assets/huduma-hub.ico");
pub const LOGO_PNG_BYTES: &[u8] = include_bytes!("../assets/huduma-hub.png");

pub const BINARY_METADATA_SIGNATURE: &str = concat!(
    "HUDUMA_HUB_BINARY_METADATA|",
    "product=Huduma Hub|",
    "publisher=Huduma Hub|",
    "version=",
    env!("CARGO_PKG_VERSION"),
    "|",
    "package=",
    env!("CARGO_PKG_NAME"),
    "|",
    "contact=imranmat254@gmail.com|",
    "copyright=Copyright (c) 2026 Huduma Hub. All rights reserved.|",
    "target=",
    env!("HUDUMA_BUILD_TARGET"),
    "|",
    "profile=",
    env!("HUDUMA_BUILD_PROFILE"),
);

pub fn metadata_json() -> Value {
    json!({
        "productName": PRODUCT_NAME,
        "packageName": PACKAGE_NAME,
        "version": APP_VERSION,
        "publisher": PUBLISHER_NAME,
        "contactEmail": PUBLISHER_EMAIL,
        "authors": AUTHORS,
        "copyright": LEGAL_COPYRIGHT,
        "description": DESCRIPTION,
        "buildTarget": BUILD_TARGET,
        "buildProfile": BUILD_PROFILE,
        "buildHost": BUILD_HOST,
        "signature": BINARY_METADATA_SIGNATURE,
        "logo": {
            "pngBytes": LOGO_PNG_BYTES.len(),
            "pngSha256": sha256_hex(LOGO_PNG_BYTES),
            "icoBytes": LOGO_ICO_BYTES.len(),
            "icoSha256": sha256_hex(LOGO_ICO_BYTES),
        }
    })
}

pub fn handle_cli_flags() -> anyhow::Result<bool> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.is_empty() {
        return Ok(false);
    }

    match args[0].as_str() {
        "-V" | "--version" => {
            println!("{} {} ({})", PRODUCT_NAME, APP_VERSION, PACKAGE_NAME);
            Ok(true)
        }
        "--metadata" | "--about" | "--info" => {
            if args.iter().any(|a| a == "--json") {
                println!("{}", serde_json::to_string_pretty(&metadata_json())?);
            } else {
                println!("Product:       {}", PRODUCT_NAME);
                println!("Package:       {}", PACKAGE_NAME);
                println!("Version:       {}", APP_VERSION);
                println!("Publisher:     {}", PUBLISHER_NAME);
                println!("Contact:       {}", PUBLISHER_EMAIL);
                println!("Authors:       {}", AUTHORS);
                println!("Copyright:     {}", LEGAL_COPYRIGHT);
                println!("Description:   {}", DESCRIPTION);
                println!("Build Target:  {}", BUILD_TARGET);
                println!("Build Profile: {}", BUILD_PROFILE);
                println!("Build Host:    {}", BUILD_HOST);
                println!(
                    "Embedded Logo: PNG ({} bytes, sha256:{}) | ICO ({} bytes, sha256:{})",
                    LOGO_PNG_BYTES.len(),
                    sha256_hex(LOGO_PNG_BYTES),
                    LOGO_ICO_BYTES.len(),
                    sha256_hex(LOGO_ICO_BYTES),
                );
            }
            Ok(true)
        }
        "--export-logo" => {
            let out_arg = args.get(1).map(|s| s.trim()).filter(|s| !s.is_empty());
            let Some(out_path_str) = out_arg else {
                anyhow::bail!("Usage: {} --export-logo <output.png|output.ico>", PACKAGE_NAME);
            };
            let out_path = Path::new(out_path_str);
            if let Some(parent) = out_path.parent() {
                if !parent.as_os_str().is_empty() {
                    std::fs::create_dir_all(parent)?;
                }
            }
            let is_ico = out_path
                .extension()
                .and_then(|e| e.to_str())
                .is_some_and(|e| e.eq_ignore_ascii_case("ico"));
            let bytes = if is_ico { LOGO_ICO_BYTES } else { LOGO_PNG_BYTES };
            std::fs::write(out_path, bytes)?;
            println!(
                "Exported {} {} logo ({} bytes) to {}",
                PRODUCT_NAME,
                if is_ico { "ICO" } else { "PNG" },
                bytes.len(),
                out_path.display()
            );
            Ok(true)
        }
        "-h" | "--help" => {
            println!("{} v{} — {}", PRODUCT_NAME, APP_VERSION, DESCRIPTION);
            println!("Publisher: {} ({})", PUBLISHER_NAME, PUBLISHER_EMAIL);
            println!();
            println!("Usage: {} [OPTIONS]", PACKAGE_NAME);
            println!();
            println!("Options:");
            println!("  -V, --version                 Print product name and version");
            println!("      --metadata [--json]       Print embedded binary & logo metadata");
            println!("      --export-logo <PATH>      Export embedded Huduma Hub logo (.png or .ico)");
            println!("  -h, --help                    Print this help message");
            Ok(true)
        }
        _ => Ok(false),
    }
}
