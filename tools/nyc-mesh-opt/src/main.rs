use flate2::write::GzEncoder;
use flate2::Compression;
use rayon::prelude::*;
use std::env;
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

const MAGIC_NYC1: u32 = 0x4E59_4331;
const MAGIC_NYC2: u32 = 0x4E59_4332;
const MAGIC_NYC3: u32 = 0x4E59_4333;

const FLAG_UV: u32 = 1;
const FLAG_COL: u32 = 2;
const FLAG_META: u32 = 4;
const FLAG_IDX_U16: u32 = 8;

#[inline]
fn align4(n: usize) -> usize {
    (n + 3) & !3
}

#[inline]
fn read_u32_le(data: &[u8], off: usize) -> u32 {
    u32::from_le_bytes([data[off], data[off + 1], data[off + 2], data[off + 3]])
}

#[inline]
fn clamp_i8_from_f32(v: f32) -> i8 {
    let scaled = (v * 127.0).round().clamp(-127.0, 127.0);
    scaled as i8
}

#[inline]
fn clamp_u8_from_f32(v: f32) -> u8 {
    let scaled = (v * 255.0).round().clamp(0.0, 255.0);
    scaled as u8
}

#[derive(Clone, Copy)]
struct OptimizeReport {
    orig_bytes: u64,
    new_bytes: u64,
    orig_verts: usize,
    unique_verts: usize,
    skipped: bool,
}

fn optimize_nyc_bin(path: &Path) -> Result<OptimizeReport, String> {
    let data = fs::read(path).map_err(|e| format!("read {}: {}", path.display(), e))?;
    let orig_bytes = data.len() as u64;
    if data.len() < 16 {
        return Ok(OptimizeReport {
            orig_bytes,
            new_bytes: orig_bytes,
            orig_verts: 0,
            unique_verts: 0,
            skipped: true,
        });
    }

    let magic = read_u32_le(&data, 0);
    if magic == MAGIC_NYC3 {
        let uv_cnt = read_u32_le(&data, 4) as usize;
        let idx_cnt = read_u32_le(&data, 8) as usize;
        return Ok(OptimizeReport {
            orig_bytes,
            new_bytes: orig_bytes,
            orig_verts: idx_cnt,
            unique_verts: uv_cnt,
            skipped: true,
        });
    }
    let is_v2 = magic == MAGIC_NYC2;
    if magic != MAGIC_NYC1 && !is_v2 {
        return Ok(OptimizeReport {
            orig_bytes,
            new_bytes: orig_bytes,
            orig_verts: 0,
            unique_verts: 0,
            skipped: true,
        });
    }

    let vc = read_u32_le(&data, 4) as usize;
    let in_flags = read_u32_le(&data, 8);
    if vc == 0 || vc % 3 != 0 {
        return Ok(OptimizeReport {
            orig_bytes,
            new_bytes: orig_bytes,
            orig_verts: vc,
            unique_verts: vc,
            skipped: true,
        });
    }

    let has_uv = (in_flags & FLAG_UV) != 0;
    let in_has_col = (in_flags & FLAG_COL) != 0;
    let has_meta = (in_flags & FLAG_META) != 0;

    let file_name = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    // createRoadMarkingsMaterial sets vertexColors: false -> drop unused RGB attribute losslessly!
    let out_has_col = in_has_col && file_name != "road_markings.bin";

    let mut off = 16usize;
    let pos_bytes = vc * 3 * 4;
    if off + pos_bytes > data.len() {
        return Err(format!("truncated pos in {}", path.display()));
    }
    let pos_slice = &data[off..off + pos_bytes];
    off += pos_bytes;

    let nrm_bytes_raw = if is_v2 { vc * 3 } else { vc * 3 * 4 };
    if off + nrm_bytes_raw > data.len() {
        return Err(format!("truncated nrm in {}", path.display()));
    }
    let nrm_slice = &data[off..off + nrm_bytes_raw];
    off += if is_v2 { align4(nrm_bytes_raw) } else { nrm_bytes_raw };

    let uv_slice = if has_uv {
        let b = vc * 2 * 4;
        if off + b > data.len() {
            return Err(format!("truncated uv in {}", path.display()));
        }
        let s = &data[off..off + b];
        off += b;
        Some(s)
    } else {
        None
    };

    let col_slice = if in_has_col {
        let b = vc * 3;
        if off + b > data.len() {
            return Err(format!("truncated col in {}", path.display()));
        }
        let s = &data[off..off + b];
        off += align4(b);
        Some(s)
    } else {
        None
    };

    let meta_slice = if has_meta {
        let b = if is_v2 { vc * 4 } else { vc * 4 * 4 };
        if off + b > data.len() {
            return Err(format!("truncated meta in {}", path.display()));
        }
        let s = &data[off..off + b];
        // off += b;
        Some(s)
    } else {
        None
    };

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct PackedVert {
        pos: [f32; 3],
        nrm: [i8; 3],
        _p0: u8,
        uv: [f32; 2],
        col: [u8; 3],
        _p1: u8,
        meta: [u8; 4],
    }

    let mut verts = vec![PackedVert::default(); vc];
    for i in 0..vc {
        let v = &mut verts[i];
        v.pos = [
            f32::from_le_bytes(pos_slice[i * 12..i * 12 + 4].try_into().unwrap()),
            f32::from_le_bytes(pos_slice[i * 12 + 4..i * 12 + 8].try_into().unwrap()),
            f32::from_le_bytes(pos_slice[i * 12 + 8..i * 12 + 12].try_into().unwrap()),
        ];
        if is_v2 {
            v.nrm = [nrm_slice[i * 3] as i8, nrm_slice[i * 3 + 1] as i8, nrm_slice[i * 3 + 2] as i8];
        } else {
            let nx = f32::from_le_bytes(nrm_slice[i * 12..i * 12 + 4].try_into().unwrap());
            let ny = f32::from_le_bytes(nrm_slice[i * 12 + 4..i * 12 + 8].try_into().unwrap());
            let nz = f32::from_le_bytes(nrm_slice[i * 12 + 8..i * 12 + 12].try_into().unwrap());
            v.nrm = [clamp_i8_from_f32(nx), clamp_i8_from_f32(ny), clamp_i8_from_f32(nz)];
        }
        if let Some(uv) = uv_slice {
            v.uv = [
                f32::from_le_bytes(uv[i * 8..i * 8 + 4].try_into().unwrap()),
                f32::from_le_bytes(uv[i * 8 + 4..i * 8 + 8].try_into().unwrap()),
            ];
        }
        if out_has_col {
            if let Some(col) = col_slice {
                v.col = [col[i * 3], col[i * 3 + 1], col[i * 3 + 2]];
            }
        }
        if let Some(meta) = meta_slice {
            if is_v2 {
                v.meta = [meta[i * 4], meta[i * 4 + 1], meta[i * 4 + 2], meta[i * 4 + 3]];
            } else {
                for c in 0..4 {
                    let f = f32::from_le_bytes(
                        meta[i * 16 + c * 4..i * 16 + (c + 1) * 4]
                            .try_into()
                            .unwrap(),
                    );
                    v.meta[c] = clamp_u8_from_f32(f);
                }
            }
        }
    }

    // 1. Lossless bit-exact vertex deduplication via meshoptimizer
    let (unique_verts, remap) = meshopt::generate_vertex_remap(&verts, None);
    let mut remapped_verts = meshopt::remap_vertex_buffer(&verts, unique_verts, &remap);
    drop(verts);
    let mut indices = meshopt::remap_index_buffer(None, vc, &remap);
    drop(remap);
    assert_eq!(indices.len(), vc, "indexCount must equal original vertex count");

    // 2. Post-transform vertex cache optimization
    meshopt::optimize_vertex_cache_in_place(&mut indices, unique_verts);

    // 3. Overdraw optimization (positions sit at byte offset 0..12 inside PackedVert)
    let raw_bytes = meshopt::typed_to_bytes(&remapped_verts);
    if let Ok(adapter) = meshopt::VertexDataAdapter::new(raw_bytes, std::mem::size_of::<PackedVert>(), 0) {
        meshopt::optimize_overdraw_in_place(&mut indices, &adapter, 1.05);
    }

    // 4. Vertex fetch locality optimization
    let final_vert_count = meshopt::optimize_vertex_fetch_in_place(&mut indices, &mut remapped_verts);

    let use_u16 = final_vert_count <= 65535;
    let mut out_flags = 0u32;
    if has_uv {
        out_flags |= FLAG_UV;
    }
    if out_has_col {
        out_flags |= FLAG_COL;
    }
    if has_meta {
        out_flags |= FLAG_META;
    }
    if use_u16 {
        out_flags |= FLAG_IDX_U16;
    }

    // Compute exact aligned NYC3 output buffer size
    let pos_len = final_vert_count * 12;
    let nrm_len = final_vert_count * 3;
    let nrm_pad = align4(nrm_len);
    let uv_len = if has_uv { final_vert_count * 8 } else { 0 };
    let col_len = if out_has_col { final_vert_count * 3 } else { 0 };
    let col_pad = align4(col_len);
    let meta_len = if has_meta { final_vert_count * 4 } else { 0 };
    let idx_raw = if use_u16 {
        indices.len() * 2
    } else {
        indices.len() * 4
    };
    let idx_pad = align4(idx_raw);

    let total_size = 20 + pos_len + nrm_pad + uv_len + col_pad + meta_len + idx_pad;
    let mut out = Vec::with_capacity(total_size);
    out.extend_from_slice(&MAGIC_NYC3.to_le_bytes());
    out.extend_from_slice(&(final_vert_count as u32).to_le_bytes());
    out.extend_from_slice(&(indices.len() as u32).to_le_bytes());
    out.extend_from_slice(&out_flags.to_le_bytes());
    out.extend_from_slice(&0u32.to_le_bytes());

    // Position (Float32x3)
    for v in &remapped_verts[..final_vert_count] {
        out.extend_from_slice(&v.pos[0].to_le_bytes());
        out.extend_from_slice(&v.pos[1].to_le_bytes());
        out.extend_from_slice(&v.pos[2].to_le_bytes());
    }
    // Normal (Int8x3, aligned to 4)
    for v in &remapped_verts[..final_vert_count] {
        out.push(v.nrm[0] as u8);
        out.push(v.nrm[1] as u8);
        out.push(v.nrm[2] as u8);
    }
    out.resize(out.len() + (nrm_pad - nrm_len), 0);
    // UV (Float32x2)
    if has_uv {
        for v in &remapped_verts[..final_vert_count] {
            out.extend_from_slice(&v.uv[0].to_le_bytes());
            out.extend_from_slice(&v.uv[1].to_le_bytes());
        }
    }
    // Color (Uint8x3, aligned to 4)
    if out_has_col {
        for v in &remapped_verts[..final_vert_count] {
            out.extend_from_slice(&v.col);
        }
        out.resize(out.len() + (col_pad - col_len), 0);
    }
    // aMeta (Uint8x4)
    if has_meta {
        for v in &remapped_verts[..final_vert_count] {
            out.extend_from_slice(&v.meta);
        }
    }
    // Index buffer (Uint16 or Uint32, aligned to 4)
    if use_u16 {
        for &idx in &indices {
            out.extend_from_slice(&(idx as u16).to_le_bytes());
        }
        out.resize(out.len() + (idx_pad - idx_raw), 0);
    } else {
        for &idx in &indices {
            out.extend_from_slice(&idx.to_le_bytes());
        }
    }
    debug_assert_eq!(out.len(), total_size);

    let new_bytes = out.len() as u64;
    let tmp_path = path.with_extension("bin.nyc3tmp");
    fs::write(&tmp_path, &out).map_err(|e| format!("write {}: {}", tmp_path.display(), e))?;
    fs::rename(&tmp_path, path).map_err(|e| format!("rename {}: {}", path.display(), e))?;

    Ok(OptimizeReport {
        orig_bytes,
        new_bytes,
        orig_verts: vc,
        unique_verts: final_vert_count,
        skipped: false,
    })
}

fn compile_buildings_bins(data_dir: &Path) -> Result<(), String> {
    let meta_path = data_dir.join("buildings_meta.json");
    if !meta_path.exists() {
        return Ok(());
    }
    let text = fs::read_to_string(&meta_path)
        .map_err(|e| format!("read {}: {}", meta_path.display(), e))?;
    let val: serde_json::Value =
        serde_json::from_str(&text).map_err(|e| format!("parse buildings_meta.json: {}", e))?;
    let arr = val
        .as_array()
        .ok_or_else(|| "buildings_meta.json is not a JSON array".to_string())?;
    let mut out = Vec::with_capacity(arr.len() * 4);
    for entry in arr {
        let bin = entry
            .as_array()
            .and_then(|a| a.first())
            .and_then(|v| v.as_u64())
            .unwrap_or(0) as u32;
        out.extend_from_slice(&bin.to_le_bytes());
    }
    let dst = data_dir.join("buildings_bins.bin");
    let tmp = data_dir.join("buildings_bins.bin.tmp");
    fs::write(&tmp, &out).map_err(|e| format!("write {}: {}", tmp.display(), e))?;
    fs::rename(&tmp, &dst).map_err(|e| format!("rename {}: {}", dst.display(), e))?;
    println!(
        "buildings_bins.bin: {} entries -> {:.2} KB (replaces {:.2} MB boot JSON)",
        arr.len(),
        out.len() as f64 / 1024.0,
        text.len() as f64 / 1_048_576.0
    );
    Ok(())
}

fn cmd_optimize_data(data_dir: &Path) -> Result<(), String> {
    let mut targets: Vec<PathBuf> = Vec::new();
    for name in [
        "roads.bin",
        "road_markings.bin",
        "sidewalks.bin",
        "land.bin",
        "parks.bin",
        "medians.bin",
        "plazas.bin",
        "lakes.bin",
        "piers.bin",
        "harbor_water.bin",
    ] {
        let p = data_dir.join(name);
        if p.exists() {
            targets.push(p);
        }
    }
    let chunks_dir = data_dir.join("chunks");
    if chunks_dir.exists() {
        for entry in fs::read_dir(&chunks_dir).map_err(|e| e.to_string())? {
            let entry = entry.map_err(|e| e.to_string())?;
            let p = entry.path();
            if p.extension().and_then(|s| s.to_str()) == Some("bin")
                && p.file_name()
                    .and_then(|s| s.to_str())
                    .map(|n| n.starts_with("bldg_"))
                    .unwrap_or(false)
            {
                targets.push(p);
            }
        }
    }
    targets.sort();
    println!("Found {} NYC mesh binaries to optimize with meshoptimizer...", targets.len());

    let results: Vec<(PathBuf, Result<OptimizeReport, String>)> = targets
        .par_iter()
        .map(|p| (p.clone(), optimize_nyc_bin(p)))
        .collect();

    let mut total_orig = 0u64;
    let mut total_new = 0u64;
    let mut converted = 0usize;
    for (p, r) in results {
        let rep = r?;
        total_orig += rep.orig_bytes;
        total_new += rep.new_bytes;
        let rel = p
            .strip_prefix(data_dir)
            .unwrap_or(&p)
            .display()
            .to_string();
        if rep.skipped {
            println!(
                "  [SKIP] {:24} {:6.2} MB (verts {} / uniq {})",
                rel,
                rep.orig_bytes as f64 / 1_048_576.0,
                rep.orig_verts,
                rep.unique_verts
            );
        } else {
            converted += 1;
            let pct_b = if rep.orig_bytes > 0 {
                100.0 * (1.0 - rep.new_bytes as f64 / rep.orig_bytes as f64)
            } else {
                0.0
            };
            let pct_v = if rep.orig_verts > 0 {
                100.0 * (1.0 - rep.unique_verts as f64 / rep.orig_verts as f64)
            } else {
                0.0
            };
            println!(
                "  [NYC3] {:24} {:6.2} MB -> {:6.2} MB (-{:4.1}%) | verts {:8} -> {:8} (-{:4.1}%)",
                rel,
                rep.orig_bytes as f64 / 1_048_576.0,
                rep.new_bytes as f64 / 1_048_576.0,
                pct_b,
                rep.orig_verts,
                rep.unique_verts,
                pct_v
            );
        }
    }

    let pct = if total_orig > 0 {
        100.0 * (1.0 - total_new as f64 / total_orig as f64)
    } else {
        0.0
    };
    println!(
        "TOTAL ({} converted): {:.2} MB -> {:.2} MB (-{:.1}%)",
        converted,
        total_orig as f64 / 1_048_576.0,
        total_new as f64 / 1_048_576.0,
        pct
    );

    compile_buildings_bins(data_dir)?;
    Ok(())
}

fn collect_files(dir: &Path, out: &mut Vec<PathBuf>) -> io::Result<()> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let p = entry.path();
        if p.is_dir() {
            collect_files(&p, out)?;
        } else if p.is_file() {
            out.push(p);
        }
    }
    Ok(())
}

fn cmd_pack_gz(src_dir: &Path, dst_dir: &Path) -> Result<(), String> {
    if dst_dir.exists() {
        fs::remove_dir_all(dst_dir).map_err(|e| format!("clean {}: {}", dst_dir.display(), e))?;
    }
    fs::create_dir_all(dst_dir).map_err(|e| format!("mkdir {}: {}", dst_dir.display(), e))?;

    let mut files = Vec::new();
    collect_files(src_dir, &mut files).map_err(|e| e.to_string())?;
    let totals: Vec<(u64, u64)> = files
        .par_iter()
        .map(|src| -> Result<(u64, u64), String> {
            let rel = src.strip_prefix(src_dir).map_err(|e| e.to_string())?;
            let dst = dst_dir.join(rel);
            if let Some(parent) = dst.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let data = fs::read(src).map_err(|e| e.to_string())?;
            let raw_len = data.len() as u64;
            let ext = src
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            let compressible = matches!(
                ext.as_str(),
                "bin" | "json" | "js" | "mjs" | "css" | "html" | "svg"
            ) && raw_len > 4096;

            if compressible {
                let mut enc = GzEncoder::new(Vec::new(), Compression::best());
                enc.write_all(&data).map_err(|e| e.to_string())?;
                let gz = enc.finish().map_err(|e| e.to_string())?;
                if (gz.len() as f64) < (raw_len as f64) * 0.95 {
                    let gz_path = PathBuf::from(format!("{}.gz", dst.display()));
                    let mut f = File::create(&gz_path).map_err(|e| e.to_string())?;
                    f.write_all(&gz).map_err(|e| e.to_string())?;
                    return Ok((raw_len, gz.len() as u64));
                }
            }
            fs::write(&dst, &data).map_err(|e| e.to_string())?;
            Ok((raw_len, raw_len))
        })
        .collect::<Result<Vec<_>, _>>()?;

    let raw_sum: u64 = totals.iter().map(|t| t.0).sum();
    let out_sum: u64 = totals.iter().map(|t| t.1).sum();
    println!(
        "pack-gz complete ({} files): {:.2} MB -> {:.2} MB (-{:.1}%)",
        files.len(),
        raw_sum as f64 / 1_048_576.0,
        out_sum as f64 / 1_048_576.0,
        if raw_sum > 0 {
            100.0 * (1.0 - out_sum as f64 / raw_sum as f64)
        } else {
            0.0
        }
    );
    Ok(())
}

fn main() {
    let args: Vec<String> = env::args().collect();
    if args.len() < 3 {
        eprintln!("Usage:");
        eprintln!("  nyc-mesh-opt optimize-data <public/data dir>");
        eprintln!("  nyc-mesh-opt pack-gz <dist dir> <out resources dir>");
        std::process::exit(2);
    }
    let res = match args[1].as_str() {
        "optimize-data" => cmd_optimize_data(Path::new(&args[2])),
        "pack-gz" => {
            if args.len() < 4 {
                eprintln!("pack-gz requires <src_dir> <dst_dir>");
                std::process::exit(2);
            }
            cmd_pack_gz(Path::new(&args[2]), Path::new(&args[3]))
        }
        other => Err(format!("unknown subcommand: {}", other)),
    };
    if let Err(err) = res {
        eprintln!("ERROR: {}", err);
        std::process::exit(1);
    }
}
