import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

import { BaselineProvenance } from './BaselineArtifacts.mjs'

const execFileAsync = promisify(execFile)

/**
 * Extracts the approved 1.0.17 sources next to the working tree.
 */
export class BaselinePackage {
    /**
     * Extracts the verified baseline commit into a temporary directory.
     * @param {string} repositoryRoot Repository root.
     * @returns {Promise<{ packageRoot: string, cleanup: () => Promise<void> }>} Extracted sources.
     */
    static async create(repositoryRoot) {
        const { sourceCommit } =
            await BaselineProvenance.capture(repositoryRoot)
        const packageRoot = await mkdtemp(join(tmpdir(), 'ecad-baseline-'))
        const cleanup = async () =>
            rm(packageRoot, { recursive: true, force: true })
        try {
            const archive = join(packageRoot, 'baseline.tar')
            await execFileAsync(
                'git',
                [
                    'archive',
                    '--format=tar',
                    `--output=${archive}`,
                    sourceCommit,
                    'src',
                    'package.json'
                ],
                { cwd: repositoryRoot }
            )
            await execFileAsync('tar', ['-xf', archive, '-C', packageRoot])
            return { packageRoot, cleanup }
        } catch (error) {
            await cleanup()
            throw error
        }
    }
}
